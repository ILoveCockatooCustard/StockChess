// Move classification and accuracy. Documented for players in docs/ANALYSIS.md.
import { Chess, type Move } from 'chess.js'
import { isBookPosition } from './book'
import { MOVE_CLASSES, type Eval, type LiveClass, type MoveAnalysis, type MoveClass } from './schema'
import { PIECE_VALUE, sacrificeValue, winningCaptures } from './tactics'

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

/** The class from the loss alone, as live play uses it. */
export function classify(loss: number, playedBest: boolean): LiveClass {
  if (playedBest) return 'best'
  if (loss < THRESHOLDS.excellent) return 'excellent'
  if (loss < THRESHOLDS.good) return 'good'
  if (loss < THRESHOLDS.inaccuracy) return 'inaccuracy'
  if (loss < THRESHOLDS.mistake) return 'mistake'
  return 'blunder'
}

export const moveAccuracy = (loss: number): number =>
  Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

/** Review rules on top of the loss thresholds. Documented in docs/ANALYSIS.md. */
export const REVIEW = {
  /** Material given up, in pawns, for a sacrifice. 2 = a minor piece for a pawn, or the exchange. */
  sacrifice: 2,
  /** A brilliant move must leave the mover at least this well off: about equal or better. */
  brilliantFloor: 45,
  /** Above this the mover was winning anyway; a sacrifice then is only brilliant if it was needed. */
  winning: 97,
  /** How much worse the second-best move must be for the played move to be great. */
  onlyMove: 10,
  /** A miss gives back the opponent's error without falling below where the mover stood before it, less this. */
  missMargin: 5
} as const

const ERRORS: readonly MoveClass[] = ['mistake', 'miss', 'blunder']
export const isError = (c: MoveClass): boolean => ERRORS.includes(c)

export interface PositionEval {
  eval: Eval
  best?: string
  bestSan?: string
  /** Evaluation of the engine's second choice, White's view. Absent with a single legal move. */
  second?: Eval
}

/** Facts about a played move that come from the rules of chess, not the engine. */
export interface MoveFacts {
  /** The position reached is in the opening book. */
  book: boolean
  /** Material the move leaves for the opponent to take, in pawns. */
  sacrifice: number
  /** Legal moves the mover had. */
  legalMoves: number
  /** The move takes back a piece on the square where the opponent just captured. */
  recapture: boolean
}

/**
 * Rule-based facts about a move, from chess.js only.
 * @param ply half-move number of the move, from 1
 * @param prev the opponent's previous move, to recognise recaptures
 */
export function moveFacts(move: Move, ply: number, prev?: Pick<Move, 'to' | 'captured'>): MoveFacts {
  const legalMoves = new Chess(move.before).moves().length
  const after = new Chess(move.after)
  const gained = move.captured ? PIECE_VALUE[move.captured] : 0
  let sacrifice = sacrificeValue(move)
  // Other pieces the move leaves to be taken, such as a defender that stepped away.
  for (const t of winningCaptures(after)) {
    if (t.square === move.to) continue
    const defended = after.isAttacked(t.square, move.color)
    const lost = defended ? Math.max(0, PIECE_VALUE[t.piece] - PIECE_VALUE[t.capture.piece]) : PIECE_VALUE[t.piece]
    sacrifice = Math.max(sacrifice, lost - gained)
  }
  return {
    book: isBookPosition(move.after, ply),
    sacrifice,
    legalMoves,
    recapture: !!prev?.captured && !!move.captured && prev.to === move.to
  }
}

export interface MoveInput {
  side: Color
  /** Position before the move, and before the opponent's previous move (for misses). */
  before: PositionEval
  after: PositionEval
  earlier?: PositionEval
  played: string
  facts?: MoveFacts
  prev?: MoveClass
}

/** The class of one move in the full review. */
export function reviewClass(m: MoveInput): { cls: MoveClass; loss: number } {
  const { side, before, after, facts } = m
  const best = before.best === m.played
  const loss = best ? 0 : winLoss(before.eval, after.eval, side)
  const base = classify(loss, best)
  const sound = loss < THRESHOLDS.excellent
  const winBefore = winPercentFor(before.eval, side)
  const winAfter = winPercentFor(after.eval, side)
  const winSecond = before.second ? winPercentFor(before.second, side) : null
  if (facts?.book && loss < THRESHOLDS.inaccuracy) return { cls: 'book', loss }
  if (facts && sound && facts.sacrifice >= REVIEW.sacrifice && winAfter >= REVIEW.brilliantFloor &&
    !(winBefore >= REVIEW.winning && winSecond !== null && winSecond >= REVIEW.winning)) return { cls: 'brilliant', loss }
  if (facts && sound && facts.legalMoves > 1 && !facts.recapture && winSecond !== null && winAfter - winSecond >= REVIEW.onlyMove)
    return { cls: 'great', loss }
  if (loss >= THRESHOLDS.inaccuracy && m.prev && isError(m.prev) && m.earlier &&
    winAfter >= winPercentFor(m.earlier.eval, side) - REVIEW.missMargin) return { cls: 'miss', loss }
  return { cls: base, loss }
}

/**
 * @param positions evaluation of every position, length = moves + 1
 * @param moves UCI moves in order
 * @param facts rule-based facts per move; without them only the loss classes are given
 */
export function analyseMoves(positions: PositionEval[], moves: string[], first: Color = 'w', facts?: MoveFacts[]): MoveAnalysis[] {
  const out: MoveAnalysis[] = []
  moves.forEach((uci, i) => {
    const side: Color = (i % 2 === 0) === (first === 'w') ? 'w' : 'b'
    const before = positions[i]
    const prev = out[i - 1]
    const { cls, loss } = reviewClass({ side, before, after: positions[i + 1], earlier: positions[i - 1], played: uci, facts: facts?.[i], prev: prev?.cls })
    out.push({
      evalAfter: positions[i + 1].eval,
      cls,
      accuracy: moveAccuracy(loss),
      best: before.best,
      bestSan: before.bestSan,
      // The opponent just erred badly and the reply let the chance slip.
      missed: !!prev && isError(prev.cls) && loss >= THRESHOLDS.inaccuracy
    })
  })
  return out
}

export interface SideSummary { accuracy: number | null; counts: Record<MoveClass, number>; missed: number }

export function summarise(analysis: MoveAnalysis[], side: Color, first: Color = 'w'): SideSummary {
  const mine = analysis.filter((_, i) => ((i % 2 === 0) === (first === 'w') ? 'w' : 'b') === side)
  const counts = Object.fromEntries(MOVE_CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>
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
