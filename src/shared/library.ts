// Searching, filtering and sorting saved items, and deciding which old matches to remove.
import { ELO_MAX, type Bot, type Coach, type Leaderboard, type MatchRecord, type Settings } from './schema'

const normal = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Every word must appear somewhere; accents and case do not matter. */
export function matchesText(query: string, ...fields: string[]): boolean {
  const hay = normal(fields.join(' '))
  return normal(query).split(/\s+/).every((w) => hay.includes(w))
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
const byDate = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt)

export const BOT_FILTERS = [['all', 'All bots'], ['mine', 'Made by you'], ['builtin', 'Built-in'], ['classic', 'Classic'], ['abilities', 'With abilities'], ['rated', 'Rated'], ['unrestricted', 'Unrestricted']] as const
export const BOT_SORTS = [['default', 'Standard order'], ['name', 'Name'], ['strong', 'Strongest first'], ['weak', 'Weakest first'], ['recent', 'Recently saved'], ['score', 'Best battle score']] as const
export type BotFilter = (typeof BOT_FILTERS)[number][0]
export type BotSort = (typeof BOT_SORTS)[number][0]

export function selectBots(bots: Bot[], o: { query: string; filter: BotFilter; sort: BotSort }, isBuiltin: (id: string) => boolean, board: Leaderboard): Bot[] {
  const keep: Record<BotFilter, (b: Bot) => boolean> = {
    all: () => true, mine: (b) => !isBuiltin(b.id), builtin: (b) => isBuiltin(b.id),
    classic: (b) => b.classic, abilities: (b) => b.abilities.some((a) => a.enabled), rated: (b) => !b.unrestricted, unrestricted: (b) => b.unrestricted
  }
  const elo = (b: Bot) => (b.unrestricted ? ELO_MAX + 1 : b.startingElo)
  const score = (b: Bot) => { const s = board[b.id]; const n = s ? s.wins + s.draws + s.losses : 0; return n ? (s.wins + s.draws / 2) / n : -1 }
  const order: Record<BotSort, ((a: Bot, b: Bot) => number) | null> = {
    default: null, name: byName, strong: (a, b) => elo(b) - elo(a) || byName(a, b), weak: (a, b) => elo(a) - elo(b) || byName(a, b),
    recent: (a, b) => byDate(a, b) || byName(a, b), score: (a, b) => score(b) - score(a) || byName(a, b)
  }
  const out = bots.filter((b) => keep[o.filter](b) && matchesText(o.query, b.name, b.description, b.personality, ...b.abilities.map((a) => a.name)))
  const cmp = order[o.sort]
  return cmp ? out.sort(cmp) : out
}

export const COACH_FILTERS = [['all', 'All coaches'], ['mine', 'Made by you'], ['builtin', 'Built-in'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']] as const
export const COACH_SORTS = [['default', 'Standard order'], ['name', 'Name'], ['strict', 'Strictest first'], ['gentle', 'Gentlest first'], ['recent', 'Recently saved']] as const
export type CoachFilter = (typeof COACH_FILTERS)[number][0]
export type CoachSort = (typeof COACH_SORTS)[number][0]

export function selectCoaches(coaches: Coach[], o: { query: string; filter: CoachFilter; sort: CoachSort }, isBuiltin: (id: string) => boolean): Coach[] {
  const keep = (c: Coach) => o.filter === 'all' || (o.filter === 'mine' ? !isBuiltin(c.id) : o.filter === 'builtin' ? isBuiltin(c.id) : c.difficulty === o.filter)
  const order: Record<CoachSort, ((a: Coach, b: Coach) => number) | null> = {
    default: null, name: byName, strict: (a, b) => b.strictness - a.strictness || byName(a, b), gentle: (a, b) => a.strictness - b.strictness || byName(a, b),
    recent: (a, b) => byDate(a, b) || byName(a, b)
  }
  const out = coaches.filter((c) => keep(c) && matchesText(o.query, c.name, c.description, c.personality))
  const cmp = order[o.sort]
  return cmp ? out.sort(cmp) : out
}

/** Ids of matches over the limits, oldest first out. Imported and kept matches are never included. */
export function expiredMatches(matches: MatchRecord[], limits: Pick<Settings, 'keepMatches' | 'keepBattles'>): string[] {
  const over = (mode: MatchRecord['mode'], limit: number) =>
    limit === 0 ? [] : matches.filter((m) => m.mode === mode && !m.keep).sort((a, b) => b.date.localeCompare(a.date)).slice(limit).map((m) => m.id)
  return [...over('play', limits.keepMatches), ...over('battle', limits.keepBattles)]
}
