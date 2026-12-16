// Move classification and accuracy. Documented for players in docs/ANALYSIS.md.
import type { Eval, MoveAnalysis, MoveClass } from './schema'

export type Color = 'w' | 'b'

/** Collapse an evaluation to centipawns; mates sit beyond any normal score. */
export function toCp(e: Eval): number {
  if (e.mate !== undefined) return Math.sign(e.mate || 1) * (10_000 - Math.min(Math.abs(e.mate), 99) * 10)
  return e.cp ?? 0
}

/** Expected score (0-100) for White. Logistic fit published by Lichess. */
export function winPercent(e: Eval): number {
  if (e.mate !== undefined) return e.mate > 0 ? 100 : 0
  const cp = Math.max(-1500, Math.min(1500, e.cp ?? 0))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export const winPercentFor = (e: Eval, side: Color): number => (side === 'w' ? winPercent(e) : 100 - winPercent(e))

/** How much expected score the mover gave away (never negative). */
export const winLoss = (before: Eval, after: Eval, side: Color): number =>
  Math.max(0, winPercentFor(before, side) - winPercentFor(after, side))

export const THRESHOLDS = { excellent: 2, good: 5, inaccuracy: 10, mistake: 15 } as const

export function classify(loss: number, playedBest: boolean): MoveClass {
  if (playedBest) return 'best'
  if (loss < THRESHOLDS.excellent) return 'excellent'
  if (loss < THRESHOLDS.good) return 'good'
  if (loss < THRESHOLDS.inaccuracy) return 'inaccuracy'
  if (loss < THRESHOLDS.mistake) return 'mistake'
  return 'blunder'
}

export const moveAccuracy = (loss: number): number =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

export interface PositionEval { eval: Eval; best?: string; bestSan?: string }

/**
 * @param positions evaluation of every position, length = moves + 1
 * @param moves UCI moves in order
 */
export function analyseMoves(positions: PositionEval[], moves: string[], first: Color = 'w'): MoveAnalysis[] {
  const out: MoveAnalysis[] = []
  moves.forEach((uci, i) => {
    const side: Color = (i % 2 === 0) === (first === 'w') ? 'w' : 'b'
    const before = positions[i]
    const after = positions[i + 1]
    const best = before.best === uci
    const loss = best ? 0 : winLoss(before.eval, after.eval, side)
    const cls = classify(loss, best)
    const prev = out[i - 1]
    out.push({
      evalAfter: after.eval,
      cls,
      accuracy: moveAccuracy(loss),
      best: before.best,
      bestSan: before.bestSan,
      // The opponent just erred badly and the reply let the chance slip.
      missed: !!prev && (prev.cls === 'mistake' || prev.cls === 'blunder') && loss >= THRESHOLDS.inaccuracy
    })
  })
  return out
}

export interface SideSummary { accuracy: number | null; counts: Record<MoveClass, number>; missed: number }

export function summarise(analysis: MoveAnalysis[], side: Color, first: Color = 'w'): SideSummary {
  const mine = analysis.filter((_, i) => ((i % 2 === 0) === (first === 'w') ? 'w' : 'b') === side)
  const counts: Record<MoveClass, number> = { best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }
  mine.forEach((m) => counts[m.cls]++)
  if (!mine.length) return { accuracy: null, counts, missed: 0 }
  const mean = mine.reduce((s, m) => s + m.accuracy, 0) / mine.length
  const harmonic = mine.length / mine.reduce((s, m) => s + 1 / Math.max(m.accuracy, 1), 0)
  return { accuracy: (mean + harmonic) / 2, counts, missed: mine.filter((m) => m.missed).length }
}

export function formatEval(e: Eval | null | undefined): string {
  if (!e) return '…'
  if (e.mate !== undefined) return Math.abs(e.mate) < 1 ? '#' : `${e.mate > 0 ? '' : '-'}M${Math.abs(e.mate)}`
  const v = (e.cp ?? 0) / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`
}
