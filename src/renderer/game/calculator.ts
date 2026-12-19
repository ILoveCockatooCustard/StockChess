// The move calculator's search: the best moves in a position set up by hand.
import type { EngineApi, EngineLine } from '@shared/engine-types'
import type { Eval } from '@shared/schema'
import { pvToSan } from '@shared/tactics'

/**
 * Like the review, repeatable: one thread, its own memory, limits in depth and nodes rather
 * than time, and memory cleared first. The same position always gives the same answer,
 * whatever the engine settings. The node caps only bound unusually complex positions.
 */
export const CALC_DEPTHS = {
  quick: { depth: 18, nodes: 3_000_000 },
  normal: { depth: 22, nodes: 12_000_000 },
  deep: { depth: 26, nodes: 40_000_000 }
} as const
export type CalcDepth = keyof typeof CALC_DEPTHS
export const CALC_SEARCH = { threads: 1, hashMb: 128 } as const

export interface CalcLine {
  /** 1 is the engine's first choice. */
  rank: number
  uci: string
  san: string
  /** From White's view, like every evaluation shown in StockChess. */
  eval: Eval
  /** The expected continuation in SAN, starting with the move itself. */
  line: string[]
  depth: number
}

/** Converts the engine's lines, which score from the side to move, into display lines. */
export function toCalcLines(fen: string, lines: EngineLine[]): CalcLine[] {
  const s = fen.split(' ')[1] === 'w' ? 1 : -1
  return [...lines].sort((a, b) => a.multipv - b.multipv).flatMap((l, i) => {
    const line = pvToSan(fen, l.pv, 12)
    if (!line.length) return []
    return [{ rank: i + 1, uci: l.pv[0], san: line[0], eval: l.mate !== undefined ? { mate: l.mate * s } : { cp: (l.cp ?? 0) * s }, line, depth: l.depth }]
  })
}

/** Resolves to null when stopped. Only give it legal positions that still have moves. */
export async function calculate(engine: EngineApi, fen: string, lines: number, level: CalcDepth): Promise<CalcLine[] | null> {
  const r = await engine.search('analysis', { fen, ...CALC_DEPTHS[level], ...CALC_SEARCH, multipv: lines, newGame: true })
  return r ? toCalcLines(fen, r.lines) : null
}

/** "12. Qh5+ g6 13. Qxe5" from a line in SAN that starts in `fen`. */
export function numberLine(fen: string, line: string[]): string {
  const [, turn, , , , full] = fen.split(' ')
  let n = Number(full) || 1
  let white = turn === 'w'
  return line.map((san, i) => {
    const text = white ? `${n}. ${san}` : i === 0 ? `${n}… ${san}` : san
    if (!white) n++
    white = !white
    return text
  }).join(' ')
}
