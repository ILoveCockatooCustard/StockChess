/** Engine roles. Each role is its own Stockfish process, so analysis never disturbs play. */
export const ENGINE_ROLES = ['white', 'black', 'analysis'] as const
export type EngineRole = (typeof ENGINE_ROLES)[number]

export interface SearchRequest {
  /** Start position; `moves` are applied on top so the engine sees repetitions. */
  fen: string
  moves?: string[]
  movetime?: number
  depth?: number
  /** Stops after this many positions. With one thread and fresh memory, repeatable. */
  nodes?: number
  multipv?: number
  /** Overrides the CPU threads setting for this search. */
  threads?: number
  /** Overrides the engine memory setting for this search, in MB. */
  hashMb?: number
  /** Clears the engine's memory first, so earlier searches cannot change the result. */
  newGame?: boolean
  /** Native UCI_Elo. Omit for full strength. */
  limitElo?: number
}

/** Scores are from the side to move. */
export interface EngineLine { multipv: number; depth: number; cp?: number; mate?: number; pv: string[] }
export interface SearchResult { best: string | null; lines: EngineLine[]; depth: number }

/** Resolves to null when the search was cancelled. */
export interface EngineApi {
  search(role: EngineRole, req: SearchRequest): Promise<SearchResult | null>
  stop(role: EngineRole): void
}

/** What an engine process is doing, for the debug overlay. */
export interface EngineStat {
  role: EngineRole
  busy: boolean
  /** null = full strength. */
  limitElo: number | null
  depth: number
  /** From the side to move. */
  cp?: number
  mate?: number
  nodes: number
  nps: number
  /** Time of the running search, or of the last one. */
  ms: number
}

export interface EngineInfo {
  id: string
  name: string
  version: string
  available: boolean
  sourceUrl: string
  eloMin: number
  eloMax: number
}
