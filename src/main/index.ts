import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, session, shell } from 'electron'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import type { AppInfo, DebugInfo, Imported, Library, LinkTarget } from '@shared/api'
import { ENGINE_ROLES } from '@shared/engine-types'
import { parseBot, parseCoach } from '@shared/migrations'
import { isLegalFen } from '@shared/position'
import { BOT_SCHEMA_VERSION, idSchema, COACH_SCHEMA_VERSION, SAVE_SCHEMA_VERSION, type Settings } from '@shared/schema'
import { EngineManager } from './engine-manager'
import { crashReport, log, versions } from './logger'
import { Storage } from './storage'
import { UpdateManager } from './updater'

declare const __REPO_URL__: string | null

// Tests and portable setups can redirect all player data.
if (process.env.STOCKCHESS_USER_DATA) app.setPath('userData', process.env.STOCKCHESS_USER_DATA)

const resources = app.isPackaged ? process.resourcesPath : app.getAppPath()
let win: BrowserWindow | null = null
let settings: Settings
let storage: Storage
let engines: EngineManager
let updates: UpdateManager

const engineLabel = (): string => engines?.list().map((e) => `${e.name} ${e.version}${e.available ? '' : ' (missing)'}`).join(', ') || 'none'
process.on('uncaughtException', (e) => crashReport('main', e.stack ?? String(e), engineLabel()))
process.on('unhandledRejection', (e) => crashReport('main-promise', e instanceof Error ? (e.stack ?? e.message) : String(e), engineLabel()))

const rendererUrl = (): string =>
  !app.isPackaged && process.env.ELECTRON_RENDERER_URL ? process.env.ELECTRON_RENDERER_URL : pathToFileURL(path.join(__dirname, '../renderer/index.html')).href

/** Every handler checks that the call comes from our own page in our own window. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handle(channel: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args) => {
    if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame || !event.senderFrame?.url.startsWith(rendererUrl()))
      throw new Error('Blocked request.')
    return fn(...args)
  })
}

const roleSchema = z.enum(ENGINE_ROLES)
// Strict patterns: these strings are written to the engine's stdin.
const searchSchema = z.object({
  // Stockfish can crash on an impossible position, such as one without a king.
  fen: z.string().max(100).regex(/^[1-8pnbrqkPNBRQK/]+ [wb] [KQkq-]{1,4} [a-h1-8-]{1,2} \d+ \d+$/).refine(isLegalFen, 'This position is not legal.'),
  moves: z.array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)).max(2000).optional(),
  movetime: z.number().min(1).max(60_000).transform(Math.round).optional(),
  depth: z.number().int().min(1).max(60).optional(),
  multipv: z.number().int().min(1).max(256).optional(),
  nodes: z.number().int().min(1).max(100_000_000).optional(),
  threads: z.number().int().min(1).max(256).optional(),
  hashMb: z.number().int().min(16).max(4096).optional(),
  newGame: z.boolean().optional(),
  limitElo: z.number().int().min(1320).max(3190).optional()
})

let cpuBefore = { busy: 0, total: 0 }
/** Share of all processor time used since the previous call, by everything on the computer. */
function systemCpu(): number {
  const now = os.cpus().reduce((s, c) => {
    const total = Object.values(c.times).reduce((a, b) => a + b, 0)
    return { busy: s.busy + total - c.times.idle, total: s.total + total }
  }, { busy: 0, total: 0 })
  const span = now.total - cpuBefore.total
  const used = span > 0 ? ((now.busy - cpuBefore.busy) / span) * 100 : 0
  cpuBefore = now
  return used
}

function applyDisplay(s: Settings, resize: boolean): void {
  if (!win) return
  if (win.isFullScreen() !== s.fullscreen) win.setFullScreen(s.fullscreen)
  if (!s.fullscreen && resize) {
    const [w, h] = s.resolution.split('x').map(Number)
    if (win.isMaximized()) win.unmaximize()
    win.setContentSize(w, h)
    win.center()
  }
}

function registerIpc(): void {
  handle('app:info', (): AppInfo => ({
    version: app.getVersion(), prerelease: app.getVersion().includes('-') || app.getVersion().startsWith('0.'),
    electron: process.versions.electron, platform: `${process.platform}-${process.arch}`,
    cpuThreads: os.availableParallelism(), memoryMb: Math.round(os.totalmem() / 1048576), repoUrl: __REPO_URL__, engines: engines.list(),
    schemas: { bot: BOT_SCHEMA_VERSION, coach: COACH_SCHEMA_VERSION, save: SAVE_SCHEMA_VERSION },
    warnings: [...new Set(storage.warnings)], dataPath: app.getPath('userData')
  }))
  handle('app:changelog', () => readFileSync(path.join(resources, 'CHANGELOG.md'), 'utf8'))
  handle('app:quit', () => app.quit())
  handle('app:open-data', () => shell.openPath(app.getPath('userData')))
  handle('app:report-error', (m) => crashReport('renderer', z.string().max(20_000).parse(m), engineLabel()))
  handle('app:debug', (): DebugInfo => {
    const m = app.getAppMetrics()
    return {
      appCpu: m.reduce((s, p) => s + p.cpu.percentCPUUsage, 0), appMemoryMb: Math.round(m.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024),
      systemCpu: systemCpu(), freeMemoryMb: Math.round(os.freemem() / 1048576), engineBuild: engines.build, engines: engines.stats()
    }
  })
  handle('app:match-active', (v) => { updates.matchActive = z.boolean().parse(v) })
  handle('app:open-link', (t: LinkTarget) => {
    const source = engines.list()[0]?.sourceUrl ?? 'https://github.com/official-stockfish/Stockfish'
    const links: Record<LinkTarget, string | null> = {
      repo: __REPO_URL__, issues: __REPO_URL__ && `${__REPO_URL__}/issues/new/choose`, releases: __REPO_URL__ && `${__REPO_URL__}/releases`,
      stockfish: 'https://stockfishchess.org', 'stockfish-source': source, licence: 'https://www.gnu.org/licenses/gpl-3.0.html'
    }
    const url = Object.hasOwn(links, t) ? links[t] : null
    if (!url) throw new Error('This link is not configured in this build.')
    return shell.openExternal(url)
  })

  handle('engine:warm-up', () => engines.warmUp())
  handle('engine:search', (role, req) => engines.search(roleSchema.parse(role), searchSchema.parse(req)))
  handle('engine:stop', (role) => engines.stop(roleSchema.parse(role)))

  handle('library:load', (): Library => ({
    bots: storage.list('bots'), coaches: storage.list('coaches'), matches: storage.list('matches'), settings, leaderboard: storage.leaderboard(), unfinished: storage.unfinished()
  }))
  handle('library:save-bot', (b) => storage.save('bots', b))
  handle('library:save-coach', (c) => storage.save('coaches', c))
  handle('library:save-match', (m) => storage.save('matches', m))
  handle('library:remove', (c, id) => storage.remove(z.enum(['bots', 'coaches', 'matches']).parse(c), z.string().parse(id)))
  handle('library:save-leaderboard', (l) => storage.saveLeaderboard(l))
  handle('library:prune-matches', (ids) => storage.pruneMatches(z.array(idSchema).max(100_000).parse(ids)))
  handle('library:save-unfinished', (u) => storage.saveUnfinished(u))
  handle('library:clear-unfinished', () => storage.clearUnfinished())
  handle('library:save-settings', (s) => {
    const prev = settings
    settings = storage.saveSettings(s)
    engines.configure(settings.engineId, { threads: settings.engineThreads, hashMb: settings.engineHashMb })
    if (prev.fullscreen !== settings.fullscreen || prev.resolution !== settings.resolution) applyDisplay(settings, prev.resolution !== settings.resolution || prev.fullscreen)
    return settings
  })

  const safeName = (n: string) => n.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'export'
  const saveText = async (name: string, ext: string, label: string, data: string): Promise<boolean> => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: `${safeName(name)}.${ext}`, filters: [{ name: label, extensions: [ext] }] })
    if (r.canceled || !r.filePath) return false
    writeFileSync(r.filePath, data, 'utf8')
    return true
  }
  const openFile = async (label: string, extensions: string[]): Promise<string | null> => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: label, extensions }] })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  }
  handle('library:export-json', (type, item) => {
    const parsed = type === 'bot' ? parseBot(item) : parseCoach(item)
    if (!parsed.ok) throw new Error(parsed.error)
    const value = { type: type === 'bot' ? 'stockchess-bot' : 'stockchess-coach', ...parsed.value, createdWith: app.getVersion() }
    return saveText(parsed.value.name, 'json', 'StockChess file', JSON.stringify(value, null, 2))
  })
  handle('library:import-json', async (): Promise<Imported | null> => {
    const file = await openFile('StockChess bot or coach', ['json'])
    if (!file) return null
    const raw = Storage.readImport(file, statSync(file).size) as Record<string, unknown>
    const isCoach = raw?.type === 'stockchess-coach' || (raw?.type === undefined && raw?.startingElo === undefined && raw?.elo === undefined)
    const parsed = isCoach ? parseCoach(raw) : parseBot(raw)
    if (!parsed.ok) throw new Error(parsed.error)
    return (isCoach ? { type: 'coach', item: parsed.value } : { type: 'bot', item: parsed.value }) as Imported
  })
  handle('library:export-pgn', (name, pgn) => saveText(z.string().parse(name), 'pgn', 'Portable Game Notation', z.string().max(2_000_000).parse(pgn)))
  handle('library:import-pgn', async () => {
    const file = await openFile('Portable Game Notation', ['pgn', 'txt'])
    if (!file) return null
    if (statSync(file).size > 1024 * 1024) throw new Error('This PGN file is too large.')
    return readFileSync(file, 'utf8')
  })
  handle('library:pick-image', async (want) => {
    const size = z.union([z.literal(128), z.literal(256)]).default(256).parse(want)
    const file = await openFile('Image', ['png', 'jpg', 'jpeg', 'webp'])
    if (!file) return null
    // Decoding and re-encoding guarantees the result is a plain bitmap.
    const img = nativeImage.createFromPath(file)
    if (img.isEmpty()) throw new Error('This image could not be read.')
    const { width, height } = img.getSize()
    const side = Math.min(width, height)
    const square = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side })
    return square.resize({ width: size, height: size, quality: 'best' }).toDataURL()
  })

  handle('updates:check', () => updates.check())
  handle('updates:download', () => updates.download())
  handle('updates:install', () => updates.install())
  handle('updates:state', () => updates.getState())
  handle('updates:reveal', () => updates.reveal())
}

function createWindow(): void {
  const [w, h] = settings.resolution.split('x').map(Number)
  win = new BrowserWindow({
    width: w, height: h, useContentSize: true, minWidth: 960, minHeight: 600, show: false, backgroundColor: '#0b0e0d', title: 'StockChess',
    fullscreen: settings.fullscreen, autoHideMenuBar: true, icon: path.join(resources, app.isPackaged ? 'icon.png' : 'build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
      devTools: !app.isPackaged, spellcheck: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required'
    }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => { win = null })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('render-process-gone', (_, d) => crashReport('renderer-process', d.reason, engineLabel()))
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      e.preventDefault()
      settings = storage.saveSettings({ ...settings, fullscreen: !settings.fullscreen })
      applyDisplay(settings, false)
      win?.webContents.send('settings:changed', settings)
    }
  })
  void win.loadURL(rendererUrl())
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  void app.whenReady().then(() => {
    log(`start ${versions()}`)
    storage = new Storage(path.join(app.getPath('userData'), 'data'), log)
    storage.cleanTrash()
    settings = storage.settings()
    engines = new EngineManager(path.join(resources, 'engines'), log)
    engines.configure(settings.engineId, { threads: settings.engineThreads, hashMb: settings.engineHashMb })
    log(`engines: ${engineLabel()}`)
    updates = new UpdateManager(() => settings, () => win?.webContents, log)
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false))
    registerIpc()
    createWindow()
    powerMonitor.on('suspend', () => win?.webContents.send('system:suspend'))
    app.on('activate', () => { if (!win) createWindow() })
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('will-quit', () => engines?.disposeAll())
}
