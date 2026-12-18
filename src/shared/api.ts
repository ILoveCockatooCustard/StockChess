// The complete contract between the sandboxed renderer and the main process.
import type { EngineApi, EngineInfo, EngineStat } from './engine-types'
import type { Bot, Coach, Leaderboard, MatchRecord, Settings, Unfinished } from './schema'

export interface AppInfo {
  version: string
  prerelease: boolean
  electron: string
  platform: string
  cpuThreads: number
  memoryMb: number
  repoUrl: string | null
  engines: EngineInfo[]
  schemas: { bot: number; coach: number; save: number }
  warnings: string[]
  dataPath: string
}

export interface Library { bots: Bot[]; coaches: Coach[]; matches: MatchRecord[]; settings: Settings; leaderboard: Leaderboard; unfinished: Unfinished | null }

export interface DebugInfo {
  /** StockChess itself without the engines, as a share of the whole computer. */
  appCpu: number
  appMemoryMb: number
  /** Everything running on the computer, engines included. */
  systemCpu: number
  freeMemoryMb: number
  engineBuild: string | null
  engines: EngineStat[]
}

export type UpdateState =
  | { status: 'idle' | 'checking' | 'current' | 'offline' }
  | { status: 'unavailable'; reason: string }
  /** canInstall: the release is signed with the owner's key. refusal: why it cannot be installed. */
  | { status: 'available'; version: string; notes: string; canInstall: boolean; portable: boolean; refusal?: string }
  | { status: 'downloading'; version: string; percent: number; transferred: number; total: number; bytesPerSecond: number }
  /** Verified against the signed checksums. For the portable version, ile is the new copy. */
  | { status: 'downloaded'; version: string; notes: string; portable: boolean; file?: string }
  | { status: 'error'; message: string; retry?: 'check' | 'download' }

export type LinkTarget = 'repo' | 'issues' | 'releases' | 'stockfish' | 'stockfish-source' | 'licence'
export type Imported = { type: 'bot'; item: Bot } | { type: 'coach'; item: Coach }

export interface StockChessApi {
  app: {
    info(): Promise<AppInfo>
    changelog(): Promise<string>
    quit(): Promise<void>
    openLink(target: LinkTarget): Promise<void>
    openDataFolder(): Promise<void>
    reportError(message: string): Promise<void>
    debug(): Promise<DebugInfo>
    setMatchActive(active: boolean): Promise<void>
    /** The computer is about to sleep. */
    onSuspend(fn: () => void): () => void
  }
  engine: EngineApi & { warmUp(): Promise<string> }
  library: {
    load(): Promise<Library>
    saveBot(b: Bot): Promise<Bot>
    saveCoach(c: Coach): Promise<Coach>
    saveMatch(m: MatchRecord): Promise<MatchRecord>
    remove(collection: 'bots' | 'coaches' | 'matches', id: string): Promise<void>
    /** Permanently deletes matches over the history limit. */
    pruneMatches(ids: string[]): Promise<void>
    saveUnfinished(u: Unfinished): Promise<void>
    clearUnfinished(): Promise<void>
    saveSettings(s: Settings): Promise<Settings>
    saveLeaderboard(l: Leaderboard): Promise<void>
    /** Resolves to false when the player cancels the dialog. */
    exportJson(type: 'bot' | 'coach', item: Bot | Coach): Promise<boolean>
    importJson(): Promise<Imported | null>
    exportPgn(name: string, pgn: string): Promise<boolean>
    importPgn(): Promise<string | null>
    /** A square PNG data URL of at most `size` pixels. */
    pickImage(size?: 128 | 256): Promise<string | null>
    /** Settings changed outside the settings screen (for example F11). */
    onSettings(fn: (s: Settings) => void): () => void
  }
  updates: {
    check(): Promise<UpdateState>
    download(): Promise<UpdateState>
    install(): Promise<void>
    /** The current state, for a screen that opens later. */
    state(): Promise<UpdateState>
    /** Shows a downloaded portable update in Explorer. */
    reveal(): Promise<void>
    onState(fn: (s: UpdateState) => void): () => void
  }
}
