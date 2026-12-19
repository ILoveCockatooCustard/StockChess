import { create } from 'zustand'
import type { AppInfo, StockChessApi, UpdateState } from '@shared/api'
import { DEFAULT_BOTS, DEFAULT_COACHES } from '@shared/defaults'
import { expiredMatches } from '@shared/library'
import { DEFAULT_SETTINGS, newId, type Bot, type Coach, type Leaderboard, type MatchRecord, type Settings, type Unfinished } from '@shared/schema'
import { audio } from './game/audio'
import type { Match, MatchConfig } from './game/match'

declare global { interface Window { stockchess: StockChessApi } }
export const api = window.stockchess

export type Screen =
  | { name: 'loading' } | { name: 'menu' } | { name: 'play' } | { name: 'bots' } | { name: 'coaches' } | { name: 'battle' }
  | { name: 'history' } | { name: 'settings'; tab?: 'Updates' } | { name: 'changelog' } | { name: 'credits' } | { name: 'tutorial' }
  | { name: 'bot-editor'; bot: Bot; tab?: 'Test' } | { name: 'coach-editor'; coach: Coach }
  | { name: 'game'; config: MatchConfig; evalBar: boolean; key: number; restore?: Unfinished }
  | { name: 'analysis'; matchId?: string }
  /** `fen` opens a position, `back` is where Back leads (the menu by default). */
  | { name: 'calculator'; fen?: string; back?: Screen }

export interface Toast { id: number; text: string; tone: 'info' | 'error' }
export interface Confirm { title: string; text: string; yes: string; danger?: boolean; run: () => void; /** A third, safer choice. */ other?: { label: string; run: () => void } }

interface State {
  screen: Screen
  info: AppInfo | null
  settings: Settings
  /** Player-made items and edited copies of built-in ones. */
  savedBots: Bot[]
  savedCoaches: Coach[]
  matches: MatchRecord[]
  leaderboard: Leaderboard
  toasts: Toast[]
  confirm: Confirm | null
  unfinished: Unfinished | null
  /** Latest state of the update manager in the main process. */
  update: UpdateState
  /** The match on screen, for the debug overlay. */
  live: Match | null
  go(screen: Screen): void
  toast(text: string, tone?: Toast['tone']): void
  ask(c: Confirm | null): void
  load(): Promise<void>
  updateSettings(patch: Partial<Settings>): void
  saveBot(b: Bot): Promise<boolean>
  saveCoach(c: Coach): Promise<boolean>
  saveMatch(m: MatchRecord): Promise<void>
  saveUnfinished(u: Unfinished | null): void
  /** Deletes matches beyond the history limits. */
  enforceHistory(): void
  remove(kind: 'bots' | 'coaches' | 'matches', id: string): Promise<void>
  saveLeaderboard(l: Leaderboard): void
  importFile(): Promise<void>
}

/** IPC wraps errors as "Error invoking remote method 'x': Error: message". */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
const upsert = <T extends { id: string }>(list: T[], item: T): T[] => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])
const overlay = <T extends { id: string }>(defaults: T[], saved: T[]): T[] => [
  ...defaults.map((d) => saved.find((s) => s.id === d.id) ?? d), ...saved.filter((s) => !defaults.some((d) => d.id === s.id))
]
export const allBots = (saved: Bot[]): Bot[] => overlay(DEFAULT_BOTS, saved)
export const allCoaches = (saved: Coach[]): Coach[] => overlay(DEFAULT_COACHES, saved)
export const isBuiltin = (id: string): boolean => [...DEFAULT_BOTS, ...DEFAULT_COACHES].some((x) => x.id === id)

let toastId = 0
let settingsTimer: ReturnType<typeof setTimeout> | undefined

export const useStore = create<State>((set, get) => ({
  screen: { name: 'loading' }, info: null, settings: DEFAULT_SETTINGS, savedBots: [], savedCoaches: [], matches: [], leaderboard: {}, toasts: [], confirm: null, unfinished: null, live: null, update: { status: 'idle' },

  go: (screen) => {
    void api.app.setMatchActive(screen.name === 'game' || screen.name === 'battle')
    audio.setScene(screen.name === 'game' || screen.name === 'battle' ? 'match' : 'menu')
    set({ screen })
  },
  toast: (text, tone = 'info') => {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }))
    if (tone === 'error') audio.play('error')
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 7000 : 3500)
  },
  ask: (confirm) => set({ confirm }),

  load: async () => {
    const lib = await api.library.load()
    const info = await api.app.info()
    set({ info, settings: lib.settings, savedBots: lib.bots, savedCoaches: lib.coaches, matches: lib.matches.sort((a, b) => b.date.localeCompare(a.date)), leaderboard: lib.leaderboard, unfinished: lib.unfinished })
    audio.configure(lib.settings)
    info.warnings.forEach((w) => get().toast(w, 'error'))
    get().enforceHistory()
  },
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch }
    set({ settings })
    audio.configure(settings)
    // Sliders change many times a second; write once they settle.
    clearTimeout(settingsTimer)
    settingsTimer = setTimeout(() => { api.library.saveSettings(get().settings).catch((e) => get().toast(errorText(e), 'error')) }, 250)
  },
  saveBot: async (b) => {
    try { const saved = await api.library.saveBot(b); set((s) => ({ savedBots: upsert(s.savedBots, saved) })); return true }
    catch (e) { get().toast(errorText(e), 'error'); return false }
  },
  saveCoach: async (c) => {
    try { const saved = await api.library.saveCoach(c); set((s) => ({ savedCoaches: upsert(s.savedCoaches, saved) })); return true }
    catch (e) { get().toast(errorText(e), 'error'); return false }
  },
  saveMatch: async (m) => {
    set((s) => ({ matches: s.matches.some((x) => x.id === m.id) ? upsert(s.matches, m) : [m, ...s.matches] }))
    try { await api.library.saveMatch(m) } catch (e) { get().toast(`Match not saved: ${errorText(e)}`, 'error') }
    get().enforceHistory()
  },
  saveUnfinished: (unfinished) => {
    if (!unfinished && !get().unfinished) return
    set({ unfinished })
    const done = unfinished ? api.library.saveUnfinished(unfinished) : api.library.clearUnfinished()
    done.catch((e) => get().toast(`Autosave failed: ${errorText(e)}`, 'error'))
  },
  enforceHistory: () => {
    const { matches, settings, screen } = get()
    const open = screen.name === 'analysis' ? screen.matchId : undefined
    const old = new Set(expiredMatches(matches, settings).filter((id) => id !== open))
    if (!old.size) return
    set({ matches: matches.filter((m) => !old.has(m.id)) })
    api.library.pruneMatches([...old]).catch((e) => get().toast(errorText(e), 'error'))
  },
  remove: async (kind, id) => {
    try {
      await api.library.remove(kind, id)
      set((s) => ({
        savedBots: kind === 'bots' ? s.savedBots.filter((x) => x.id !== id) : s.savedBots,
        savedCoaches: kind === 'coaches' ? s.savedCoaches.filter((x) => x.id !== id) : s.savedCoaches,
        matches: kind === 'matches' ? s.matches.filter((x) => x.id !== id) : s.matches
      }))
    } catch (e) { get().toast(errorText(e), 'error') }
  },
  saveLeaderboard: (leaderboard) => {
    set({ leaderboard })
    api.library.saveLeaderboard(leaderboard).catch((e) => get().toast(errorText(e), 'error'))
  },
  importFile: async () => {
    try {
      const r = await api.library.importJson()
      if (!r) return
      // Imports always get a fresh id: they must never replace something the player owns.
      const version = get().info?.version ?? 'unknown'
      const ok = r.type === 'bot'
        ? await get().saveBot({ ...r.item, id: newId('bot'), createdWith: version })
        : await get().saveCoach({ ...r.item, id: newId('coach'), createdWith: version })
      if (ok) get().toast(`${r.item.name} joined your ${r.type === 'bot' ? 'bots' : 'coaches'}.`)
    } catch (e) { get().toast(errorText(e), 'error') }
  }
}))
