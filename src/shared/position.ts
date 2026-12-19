// Positions set up by hand for the move calculator: editing, FEN and legality.
// Stockfish may crash or answer nonsense on an impossible position, so every position
// is checked here before it reaches the engine, in the interface and again in main.
import { Chess, type Color, type Square } from 'chess.js'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const EMPTY_BOARD: readonly string[] = Array<string>(64).fill('')

/** Piece letters as in FEN: upper case is White. */
export const PIECE_LETTERS = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'] as const
export type PieceLetter = (typeof PIECE_LETTERS)[number]

export interface Setup {
  /** 64 squares from a8 to h1, in FEN order. '' is empty. */
  board: string[]
  turn: Color
  /** Any of K, Q, k and q. */
  castling: string
  ep: string | null
}

const FILES = 'abcdefgh'
export const squareAt = (i: number): Square => `${FILES[i % 8]}${8 - Math.floor(i / 8)}` as Square
export const indexOf = (sq: string): number => (8 - Number(sq[1])) * 8 + FILES.indexOf(sq[0])
const isWhite = (p: string) => p !== '' && p === p.toUpperCase()

/** A FEN with exactly six fields, the shape the engine accepts. */
const FEN_SHAPE = /^([1-8pnbrqkPNBRQK]{1,8}\/){7}[1-8pnbrqkPNBRQK]{1,8} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

/** Reads a FEN. Returns null when its shape is wrong; legality is checked by `problems`. */
export function parseFen(fen: string): Setup | null {
  const text = fen.trim().replace(/\s+/g, ' ')
  // Four-field FENs (no move counters) are common when pasting.
  const full = text.split(' ').length === 4 ? `${text} 0 1` : text
  if (!FEN_SHAPE.test(full) || full.split(' ')[2] === '') return null
  const [rows, turn, castling, ep] = full.split(' ')
  const board: string[] = []
  for (const row of rows.split('/')) {
    let n = 0
    for (const ch of row) {
      if (/\d/.test(ch)) { for (let k = 0; k < Number(ch); k++) board.push(''); n += Number(ch) } else { board.push(ch); n++ }
    }
    if (n !== 8) return null
  }
  return { board, turn: turn as Color, castling: castling === '-' ? '' : castling, ep: ep === '-' ? null : ep }
}

/** Castling rights that the king and rook positions allow. */
export function castlingOptions(board: readonly string[]): string {
  const at = (sq: string) => board[indexOf(sq)]
  return [
    at('e1') === 'K' && at('h1') === 'R' ? 'K' : '', at('e1') === 'K' && at('a1') === 'R' ? 'Q' : '',
    at('e8') === 'k' && at('h8') === 'r' ? 'k' : '', at('e8') === 'k' && at('a8') === 'r' ? 'q' : ''
  ].join('')
}

/** En passant squares where a capture is really possible after a two-square pawn move. */
export function epOptions(board: readonly string[], turn: Color): string[] {
  const [rank, mover, enemy, dir] = turn === 'w' ? [6, 'P', 'p', 1] : [3, 'p', 'P', -1]
  const out: string[] = []
  for (let f = 0; f < 8; f++) {
    const sq = `${FILES[f]}${rank}`
    const pawn = `${FILES[f]}${rank - dir}`, from = `${FILES[f]}${rank + dir}`
    if (board[indexOf(sq)] || board[indexOf(from)] || board[indexOf(pawn)] !== enemy) continue
    const capturers = [f - 1, f + 1].filter((x) => x >= 0 && x < 8).map((x) => board[indexOf(`${FILES[x]}${rank - dir}`)])
    if (capturers.includes(mover)) out.push(sq)
  }
  return out
}

/** The FEN of a setup, keeping only castling rights and an en passant square that can exist. */
export function toFen(s: Setup): string {
  const rows: string[] = []
  for (let r = 0; r < 8; r++) {
    let row = ''; let gap = 0
    for (let f = 0; f < 8; f++) {
      const p = s.board[r * 8 + f]
      if (!p) gap++; else { if (gap) row += gap; gap = 0; row += p }
    }
    rows.push(gap ? row + gap : row)
  }
  const allowed = castlingOptions(s.board)
  const castling = [...'KQkq'].filter((c) => s.castling.includes(c) && allowed.includes(c)).join('') || '-'
  const ep = s.ep && epOptions(s.board, s.turn).includes(s.ep) ? s.ep : '-'
  return `${rows.join('/')} ${s.turn} ${castling} ${ep} 0 1`
}

const NAME: Record<Color, string> = { w: 'White', b: 'Black' }

/** Why a position cannot be calculated, in plain words. Empty when it is legal. */
export function problems(s: Setup): string[] {
  const out: string[] = []
  const count = (p: string) => s.board.filter((x) => x === p).length
  for (const c of ['w', 'b'] as const) {
    const L = (p: string) => (c === 'w' ? p.toUpperCase() : p)
    const kings = count(L('k'))
    if (kings !== 1) out.push(`${NAME[c]} needs exactly one king.`)
    const pieces = s.board.filter((p) => p && isWhite(p) === (c === 'w')).length
    const pawns = count(L('p'))
    if (pieces > 16) out.push(`${NAME[c]} has more than 16 pieces.`)
    else if (pawns > 8) out.push(`${NAME[c]} has more than 8 pawns.`)
    else {
      const extra = Math.max(0, count(L('q')) - 1) + Math.max(0, count(L('r')) - 2) + Math.max(0, count(L('b')) - 2) + Math.max(0, count(L('n')) - 2)
      if (extra > 8 - pawns) out.push(`${NAME[c]} has more pieces than promotions could give it. Each extra queen, rook, bishop or knight needs a pawn fewer.`)
    }
  }
  if ([...s.board.slice(0, 8), ...s.board.slice(56)].some((p) => p === 'P' || p === 'p')) out.push('Pawns cannot stand on the first or last rank.')
  if (out.length) return out
  const chess = new Chess(toFen(s), { skipValidation: true })
  const other: Color = s.turn === 'w' ? 'b' : 'w'
  const kingOf = (c: Color) => squareAt(s.board.indexOf(c === 'w' ? 'K' : 'k'))
  if (chess.isAttacked(kingOf(other), s.turn)) out.push(`${NAME[other]} is in check, but it is ${NAME[s.turn]}'s turn. Change the side to move or the position.`)
  else if (chess.attackers(kingOf(s.turn), other).length > 2) out.push(`${NAME[s.turn]}'s king is attacked by more than two pieces, which cannot happen in a game.`)
  return out
}

/** A FEN that is safe to give the engine: the right shape and a legal position. */
export function isLegalFen(fen: string): boolean {
  const s = parseFen(fen)
  return s !== null && problems(s).length === 0
}

export type Outcome = 'checkmate' | 'stalemate' | 'insufficient' | null

/** Whether the side to move has a game left. Only for legal positions. */
export function outcome(fen: string): Outcome {
  const c = new Chess(fen, { skipValidation: true })
  if (c.isCheckmate()) return 'checkmate'
  if (c.isStalemate()) return 'stalemate'
  if (c.isInsufficientMaterial()) return 'insufficient'
  return null
}

/** Puts a piece on a square, or clears it. Only one king of each colour: placing one moves it. */
export function placePiece(board: readonly string[], sq: string, piece: PieceLetter | ''): string[] {
  const next = [...board]
  if (piece === 'K' || piece === 'k') { const old = next.indexOf(piece); if (old >= 0) next[old] = '' }
  next[indexOf(sq)] = piece
  return next
}

/** Moves whatever stands on `from` to `to`; `to` null takes it off the board. */
export function shiftPiece(board: readonly string[], from: string, to: string | null): string[] {
  const next = [...board]
  const p = next[indexOf(from)]
  next[indexOf(from)] = ''
  if (to) next[indexOf(to)] = p
  return next
}
