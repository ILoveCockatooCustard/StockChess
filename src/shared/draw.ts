// Draw offers and draw rules that chess.js does not cover.
import type { Chess, Color, PieceSymbol } from 'chess.js'
import type { Bot } from './schema'

/** Own moves before a bot will discuss a draw at all. */
export const DRAW_MIN_MOVE = 10

/**
 * A bot accepts when the engine says it is not clearly better. Aggressive bots want
 * to be slightly worse first; passive ones settle for less than they could have.
 * @param evalCp evaluation from the bot's point of view
 */
export function acceptsDraw(evalCp: number, moveNumber: number, aggressiveness: number): boolean {
  return moveNumber >= DRAW_MIN_MOVE && evalCp <= 30 - (aggressiveness - 50) * 0.8
}

/** @param recent evaluations after the latest moves, from the bot's point of view */
export function wantsDraw(recent: (number | undefined)[], moveNumber: number, aggressiveness: number, personality: Bot['personality']): boolean {
  const now = recent.at(-1)
  if (now === undefined) return false
  if (personality === 'timid' && moveNumber >= 15 && now <= -120 && now >= -500) return true
  return moveNumber >= 40 && aggressiveness <= 60 && recent.length >= 8 && recent.every((e) => e !== undefined && Math.abs(e) <= 25)
}

/**
 * True when `color` could not checkmate by any series of legal moves, so the game is
 * drawn if the opponent runs out of time (FIDE 6.9).
 */
export function cannotWin(chess: Chess, color: Color): boolean {
  const own: PieceSymbol[] = []
  const enemy: PieceSymbol[] = []
  const bishopShades = new Set<number>()
  chess.board().forEach((row, r) => row.forEach((p, f) => {
    if (!p || p.type === 'k') return
    ;(p.color === color ? own : enemy).push(p.type)
    if (p.type === 'b') bishopShades.add((r + f) % 2)
  }))
  if (!own.length) return true
  if (own.some((t) => t === 'p' || t === 'r' || t === 'q')) return false
  // A lone knight needs an enemy piece other than a queen to help block the king in.
  if (own.includes('n')) return own.length === 1 && enemy.every((t) => t === 'q')
  // Only bishops: no mate while every bishop runs on one colour and nothing else can help.
  return bishopShades.size === 1 && !enemy.includes('p') && !enemy.includes('n')
}
