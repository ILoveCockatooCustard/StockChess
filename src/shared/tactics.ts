// Rule-based tactical facts derived with chess.js only. No engine, no guesses.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
export const PIECE_NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

export function material(chess: Chess, color: Color): number {
  let total = 0
  for (const row of chess.board()) for (const p of row) if (p && p.color === color && p.type !== 'k') total += PIECE_VALUE[p.type]
  return total
}

/** The same position with the other side to move, or null when that would be illegal. */
export function passTurn(fen: string): Chess | null {
  if (new Chess(fen).inCheck()) return null
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  try { return new Chess(parts.join(' ')) } catch { return null }
}

export interface Threat { square: Square; piece: PieceSymbol; capture: Move }

/**
 * Pieces that `chess.turn()` could win right now with a legal capture: either the
 * capturer is worth less, or the captured piece cannot be legally recaptured.
 */
export function winningCaptures(chess: Chess): Threat[] {
  const best = new Map<Square, Threat>()
  for (const m of chess.moves({ verbose: true })) {
    if (!m.captured || m.isEnPassant()) continue
    const gain = PIECE_VALUE[m.captured] - PIECE_VALUE[m.piece]
    let wins = gain > 0
    if (!wins) {
      const after = new Chess(m.after)
      wins = !after.moves({ verbose: true }).some((r) => r.to === m.to)
    }
    if (wins && !best.has(m.to)) best.set(m.to, { square: m.to, piece: m.captured, capture: m })
  }
  return [...best.values()].sort((a, b) => PIECE_VALUE[b.piece] - PIECE_VALUE[a.piece])
}

/** Pieces of the side to move that the opponent threatens to win next. */
export function hangingPieces(fen: string): Threat[] {
  const passed = passTurn(fen)
  return passed ? winningCaptures(passed) : []
}

/** A move with which the opponent would checkmate if the side to move did nothing. */
export function mateThreat(fen: string): Move | null {
  const passed = passTurn(fen)
  return passed?.moves({ verbose: true }).find((m) => m.san.endsWith('#')) ?? null
}

/** Material the mover risks on the destination square (0 when the move is materially sound). */
export function sacrificeValue(m: Move): number {
  const invested = PIECE_VALUE[m.piece] - (m.captured ? PIECE_VALUE[m.captured] : 0)
  if (m.piece === 'k' || invested <= 0) return 0
  const after = new Chess(m.after)
  // Only pieces that attack the square can recapture; listing all replies would be slow.
  const recaptures = after.attackers(m.to, after.turn()).flatMap((square) => after.moves({ square, verbose: true }).filter((r) => r.to === m.to))
  if (!recaptures.length) return 0
  const cheapest = Math.min(...recaptures.map((r) => PIECE_VALUE[r.piece]))
  const defended = after.isAttacked(m.to, m.color)
  return defended ? Math.max(0, invested - cheapest) : invested
}

const file = (s: Square) => s.charCodeAt(0) - 97
const rank = (s: Square) => Number(s[1]) - 1
const distance = (a: Square, b: Square) => Math.max(Math.abs(file(a) - file(b)), Math.abs(rank(a) - rank(b)))

/** -1 (passive) … +1 (aggressive), from checks, captures, king proximity and advancement. */
export function aggression(m: Move, enemyKing: Square | undefined): number {
  let s = 0
  if (m.san.includes('+') || m.san.includes('#')) s += 0.5
  if (m.captured) s += 0.3
  const forward = (rank(m.to) - rank(m.from)) * (m.color === 'w' ? 1 : -1)
  s += Math.max(-0.4, Math.min(0.4, forward * 0.12))
  if (enemyKing) s += Math.max(-0.3, Math.min(0.3, (distance(m.from, enemyKing) - distance(m.to, enemyKing)) * 0.1))
  if (m.isKingsideCastle() || m.isQueensideCastle()) s -= 0.4
  return Math.max(-1, Math.min(1, s))
}

export function uciToMove(fen: string, uci: string): Move | null {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch { return null }
}

/** Convert an engine PV to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[], max = 6): string[] {
  const c = new Chess(fen)
  const out: string[] = []
  for (const uci of pv.slice(0, max)) {
    try { out.push(c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san) } catch { break }
  }
  return out
}
