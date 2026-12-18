// Turns a bot's effective settings into an actual move.
//
//  unrestricted      full-strength Stockfish, nothing else touches the move
//  Elo >= 1320       Stockfish's own UCI_LimitStrength / UCI_Elo
//  Elo <  1320       SIMULATED: sample from real evaluations of every legal move
//
// On top of either rated mode a bot may make deliberate errors (chosen by real
// evaluation loss) and may prefer moves that fit its style among near-equals.
import { Chess, type Move } from 'chess.js'
import { NATIVE_ELO_MIN, type Bot } from './schema'
import type { Effective } from './rules'
import type { EngineApi, EngineLine, EngineRole, SearchRequest } from './engine-types'
import { aggression, other, sacrificeValue } from './tactics'
import { bookMove } from './openings'

export type MoveSource = 'book' | 'unrestricted' | 'native' | 'simulated' | 'style' | 'inaccuracy' | 'mistake' | 'blunder'
export interface ChosenMove { uci: string; source: MoveSource; loss?: number }

/** Centipawn loss bands for deliberate errors. */
export const ERROR_BANDS = { inaccuracy: [50, 100], mistake: [100, 250], blunder: [250, 2000] } as const
type ErrorKind = keyof typeof ERROR_BANDS

interface Candidate { uci: string; score: number; loss: number }

const lineScore = (l: EngineLine): number => {
  if (l.mate !== undefined) return l.mate > 0 ? 1500 - Math.min(l.mate, 50) : -1500 + Math.min(-l.mate, 50)
  return Math.max(-1200, Math.min(1200, l.cp ?? 0))
}

export function toCandidates(lines: EngineLine[]): Candidate[] {
  const c = lines.filter((l) => l.pv[0]).map((l) => ({ uci: l.pv[0], score: lineScore(l), loss: 0 }))
  const top = Math.max(...c.map((x) => x.score))
  return c.map((x) => ({ ...x, loss: top - x.score })).sort((a, b) => a.loss - b.loss)
}

/**
 * Simulated rating parameters. Calibrated by scripts/calibrate.ts; see docs/ELO.md.
 * `deepShare` is the share of moves searched to depth 2 instead of 1. Mixing the two
 * avoids a jump in strength at the rating where a fixed depth would change.
 */
export function simulatedParams(elo: number): { deepShare: number; temperature: number } {
  const t = Math.max(0, Math.min(1, (elo - 100) / (NATIVE_ELO_MIN - 100)))
  return { deepShare: t, temperature: 38 * Math.pow(10, 0.667 * (1 - t)) }
}

/** Boltzmann sampling: the more a move loses, the less likely it is. */
export function pickSimulated(cands: Candidate[], elo: number, maxLoss: number, rng: () => number): Candidate {
  const { temperature } = simulatedParams(elo)
  const pool = cands.filter((c) => c.loss <= maxLoss)
  const weights = pool.map((c) => Math.exp(-c.loss / temperature))
  let r = rng() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) if ((r -= weights[i]) <= 0) return pool[i]
  return pool[0]
}

export function rollError(eff: Effective, bot: Bot, rng: () => number): ErrorKind | null {
  const r = rng() * 100
  const blunder = eff.blundersEnabled ? eff.blunderProbability : 0
  if (r < blunder) return 'blunder'
  if (r < blunder + bot.mistakeProbability) return 'mistake'
  if (r < blunder + bot.mistakeProbability + bot.inaccuracyProbability) return 'inaccuracy'
  return null
}

/** A move whose real loss falls in the requested band, else in the next milder one. */
export function pickError(cands: Candidate[], kind: ErrorKind, maxSeverity: number, rng: () => number): { cand: Candidate; kind: ErrorKind } | null {
  const order: ErrorKind[] = ['blunder', 'mistake', 'inaccuracy']
  for (const k of order.slice(order.indexOf(kind))) {
    const [lo, hi] = ERROR_BANDS[k]
    const pool = cands.filter((c) => c.loss >= lo && c.loss < hi && c.loss <= maxSeverity)
    if (pool.length) return { cand: pool[Math.floor(rng() * pool.length)], kind: k }
  }
  return null
}

/** How many centipawns style may outweigh, set by the bot's risk tolerance. */
export const styleTolerance = (bot: Bot): number => 12 + bot.riskTolerance * 0.6

/** Style bonus in centipawns. */
export function styleBonus(m: Move, enemyKing: ReturnType<Chess['findPiece']>[number] | undefined, eff: Effective, bot: Bot): number {
  const lean = (eff.aggressiveness - 50) / 50
  return lean * aggression(m, enemyKing) * 50 + (sacrificeValue(m) > 0 ? (bot.sacrifice / 100) * 80 : 0)
}

export interface ChooseInput {
  engine: EngineApi
  role: EngineRole
  bot: Bot
  eff: Effective
  startFen: string
  moves: string[]
  history: string[]
  /** Position to move in. */
  chess: Chess
  /** Already limited by clock and settings. */
  movetime: number
  rng?: () => number
}

/** Returns null if any underlying search was cancelled. */
export async function chooseMove(i: ChooseInput): Promise<ChosenMove | null> {
  const rng = i.rng ?? Math.random
  const { engine, role, eff, bot, chess } = i
  const pos: Pick<SearchRequest, 'fen' | 'moves'> = { fen: i.startFen, moves: i.moves }
  const legal = chess.moves({ verbose: true })
  if (!legal.length) return null
  const byUci = new Map(legal.map((m) => [m.lan, m]))

  if (bot.openings.length && i.startFen === new Chess().fen()) {
    const san = bookMove(bot.openings, i.history, chess.turn(), rng)
    const m = san && legal.find((x) => x.san === san)
    if (m) return { uci: m.lan, source: 'book' }
  }

  if (eff.unrestricted) {
    const r = await engine.search(role, { ...pos, movetime: i.movetime })
    return r?.best ? { uci: r.best, source: 'unrestricted' } : null
  }

  const severity = eff.blundersEnabled ? bot.maxSeverity : Math.min(bot.maxSeverity, ERROR_BANDS.blunder[0] - 1)

  const error = rollError(eff, bot, rng)
  if (error) {
    const r = await engine.search(role, { ...pos, depth: 10, movetime: Math.max(150, i.movetime), multipv: 256 })
    if (!r) return null
    const hit = r.lines.length ? pickError(toCandidates(r.lines), error, severity, rng) : null
    if (hit) return { uci: hit.cand.uci, source: hit.kind, loss: hit.cand.loss }
  }

  const styled = eff.aggressiveness !== 50 || bot.sacrifice > 0
  const enemyKing = chess.findPiece({ type: 'k', color: other(chess.turn()) })[0]

  if (eff.elo < NATIVE_ELO_MIN) {
    const depth = rng() < simulatedParams(eff.elo).deepShare ? 2 : 1
    const r = await engine.search(role, { ...pos, depth, multipv: 256 })
    if (!r) return null
    if (!r.lines.length) return r.best ? { uci: r.best, source: 'simulated' } : null
    const real = toCandidates(r.lines)
    let cands = real
    if (styled) {
      // Style shifts the weighting, so a fitting move can become likelier than the engine's
      // favourite. Moves beyond the severity limit stay excluded.
      const tolerance = styleTolerance(bot)
      cands = real.map((c) => {
        const m = byUci.get(c.uci)
        return c.loss <= severity && m ? { ...c, loss: Math.min(severity, c.loss - Math.max(-tolerance, Math.min(tolerance, styleBonus(m, enemyKing, eff, bot)))) } : c
      })
    }
    const pick = pickSimulated(cands, eff.elo, severity, rng)
    return { uci: pick.uci, source: 'simulated', loss: real.find((c) => c.uci === pick.uci)?.loss }
  }

  const native = await engine.search(role, { ...pos, movetime: i.movetime, limitElo: eff.elo })
  if (!native) return null
  if (!native.best) return null
  if (styled) {
    const r = await engine.search(role, { ...pos, depth: 10, movetime: 150, multipv: 12 })
    if (!r) return null
    const cands = toCandidates(r.lines)
    const base = cands.find((c) => c.uci === native.best)
    const baseMove = byUci.get(native.best)
    if (base && baseMove) {
      // Style may swap the limiter's move only for one the deeper search rates no better and at most the risk
      // tolerance worse. Allowing better moves made styled bots about 90 Elo stronger than labelled (docs/ELO.md).
      const tolerance = styleTolerance(bot)
      let best = { uci: base.uci, value: styleBonus(baseMove, enemyKing, eff, bot) }
      for (const c of cands) {
        const m = byUci.get(c.uci)
        if (!m || c.score > base.score || base.score - c.score > tolerance) continue
        const value = styleBonus(m, enemyKing, eff, bot) + (c.score - base.score) * 0.3
        if (value > best.value + 5) best = { uci: c.uci, value }
      }
      if (best.uci !== base.uci) return { uci: best.uci, source: 'style' }
    }
  }
  return { uci: native.best, source: 'native' }
}

/** Time for one move, respecting the clock. */
export function allocateTime(wantMs: number, maxMs: number, remainingMs: number | null, incrementMs: number): number {
  let t = Math.min(wantMs, maxMs)
  if (remainingMs !== null) t = Math.min(t, remainingMs / 25 + incrementMs * 0.7, remainingMs * 0.5)
  return Math.max(20, Math.round(t))
}
