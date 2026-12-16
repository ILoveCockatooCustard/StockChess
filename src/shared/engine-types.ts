/** Engine roles. Each role is its own Stockfish process, so analysis never disturbs play. */
export const ENGINE_ROLES = ['white', 'black', 'analysis'] as const
export type EngineRole = (typeof ENGINE_ROLES)[number]

export interface SearchRequest {
  /** Start position; `moves` are applied on top so the engine sees repetitions. */
  fen: string
  moves?: string[]
  movetime?: number
  depth?: number
  multipv?: number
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

export interface EngineInfo {
  id: string
  name: string
  version: string
  available: boolean
  sourceUrl: string
  eloMin: number
  eloMax: number
}
