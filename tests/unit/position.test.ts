// Positions set up by hand for the move calculator.
import { describe, expect, it } from 'vitest'
import {
  castlingOptions, EMPTY_BOARD, epOptions, isLegalFen, outcome, parseFen, placePiece, problems, shiftPiece, START_FEN, toFen, type Setup
} from '@shared/position'
import { numberLine, toCalcLines } from '../../src/renderer/game/calculator'

const setup = (fen: string): Setup => parseFen(fen)!
const issues = (fen: string) => problems(setup(fen))

describe('FEN', () => {
  it('reads and writes the same FEN', () => {
    for (const fen of [START_FEN, 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', '8/8/8/3pP3/8/8/8/k6K w - d6 0 1']) expect(toFen(setup(fen))).toBe(fen)
  })
  it('accepts a FEN without move counters, as often pasted', () => {
    expect(parseFen('8/8/8/8/8/8/8/k6K w - -')).not.toBeNull()
  })
  it('refuses text that is not a FEN', () => {
    for (const bad of ['', 'hello', '8/8/8 w - - 0 1', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1', '9/8/8/8/8/8/8/8 w - - 0 1',
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNX w KQkq - 0 1', 'rnbqkbnr/ppppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', `${START_FEN}; quit`]) expect(parseFen(bad)).toBeNull()
  })
  it('keeps only castling rights that the king and rooks allow', () => {
    const s = setup('r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1')
    expect(castlingOptions(s.board)).toBe('Kq')
    expect(toFen(s).split(' ')[2]).toBe('Kq')
  })
  it('keeps an en passant square only when the capture is possible', () => {
    expect(epOptions(setup('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1').board, 'w')).toEqual(['d6'])
    expect(toFen(setup('4k3/8/8/3p4/8/8/8/4K3 w - d6 0 1')).split(' ')[3]).toBe('-')
    expect(epOptions(setup('4k3/8/8/8/4pP2/8/8/4K3 b - - 0 1').board, 'b')).toEqual(['f3'])
  })
})

describe('legal positions', () => {
  it('accepts real positions', () => {
    for (const fen of [START_FEN, '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', '7k/8/8/8/8/8/8/K7 b - - 0 1']) expect(issues(fen)).toEqual([])
  })
  it('needs exactly one king of each colour', () => {
    expect(issues('8/8/8/8/8/8/8/K7 w - - 0 1')).toContain('Black needs exactly one king.')
    expect(issues('k7/8/8/8/8/8/8/KK6 w - - 0 1')).toContain('White needs exactly one king.')
    expect(problems({ board: [...EMPTY_BOARD], turn: 'w', castling: '', ep: null })).toHaveLength(2)
  })
  it('refuses pawns on the first and last ranks', () => {
    expect(issues('P6k/8/8/8/8/8/8/K7 w - - 0 1')).toContain('Pawns cannot stand on the first or last rank.')
    expect(issues('7k/8/8/8/8/8/8/K2p4 w - - 0 1')).toContain('Pawns cannot stand on the first or last rank.')
  })
  it('refuses more pieces than a game can produce', () => {
    expect(issues('7k/8/8/8/8/PPPPPPPP/P7/K7 w - - 0 1')).toContain('White has more than 8 pawns.')
    expect(issues('7k/8/QQQQQQQQ/QQQQQQQQ/8/8/8/K7 w - - 0 1')).toContain('White has more than 16 pieces.')
    expect(issues('7k/8/8/8/8/QQ6/PPPPPPPP/K7 w - - 0 1')[0]).toMatch(/promotions/)
    // Nine queens and no pawns is possible: eight promoted.
    expect(issues('7k/8/8/8/8/QQQQQQQQ/Q7/K7 b - - 0 1')).toEqual([])
  })
  it('refuses a position where the side not to move is in check', () => {
    expect(issues('k7/8/8/8/8/8/8/K6r w - - 0 1')).toEqual([])
    expect(issues('k7/8/8/8/8/8/8/K6r b - - 0 1')[0]).toMatch(/White is in check, but it is Black's turn/)
    // Touching kings: each attacks the other.
    expect(issues('8/8/8/3kK3/8/8/8/8 w - - 0 1')).toHaveLength(1)
  })
  it('refuses a king attacked by three pieces', () => {
    // The rooks on a5 and c1 and the knight on b3 all attack a1.
    expect(issues('7k/8/8/r7/8/1n6/8/K1r5 w - - 0 1')[0]).toMatch(/more than two pieces/)
    // A double check is possible.
    expect(issues('7k/8/8/r7/8/1n6/8/K7 w - - 0 1')).toEqual([])
  })
  it('the main process uses the same check before anything reaches the engine', () => {
    expect(isLegalFen(START_FEN)).toBe(true)
    expect(isLegalFen('8/8/8/8/8/8/8/K7 w - - 0 1')).toBe(false)
    expect(isLegalFen('k7/8/8/8/8/8/8/K6r b - - 0 1')).toBe(false)
  })
  it('knows when there is nothing to calculate', () => {
    expect(outcome('k7/1Q6/1K6/8/8/8/8/8 b - - 0 1')).toBe('checkmate')
    expect(outcome('k7/8/1QK5/8/8/8/8/8 b - - 0 1')).toBe('stalemate')
    expect(outcome('k7/8/8/8/8/8/8/K7 w - - 0 1')).toBe('insufficient')
    expect(outcome(START_FEN)).toBeNull()
  })
})

describe('editing the board', () => {
  it('places, replaces and removes pieces', () => {
    let b = placePiece(EMPTY_BOARD, 'e4', 'Q')
    expect(toFen({ board: b, turn: 'w', castling: '', ep: null }).split(' ')[0]).toBe('8/8/8/8/4Q3/8/8/8')
    b = placePiece(b, 'e4', 'n')
    expect(b.filter(Boolean)).toEqual(['n'])
    expect(placePiece(b, 'e4', '').filter(Boolean)).toEqual([])
  })
  it('moves a king instead of adding a second one', () => {
    const b = placePiece(placePiece(EMPTY_BOARD, 'e1', 'K'), 'g1', 'K')
    expect(b.filter((p) => p === 'K')).toHaveLength(1)
    expect(toFen({ board: b, turn: 'w', castling: '', ep: null }).split(' ')[0]).toBe('8/8/8/8/8/8/8/6K1')
  })
  it('drags pieces to another square or off the board', () => {
    const b = setup(START_FEN).board
    expect(toFen({ ...setup(START_FEN), board: shiftPiece(b, 'e2', 'e4') }).split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR')
    expect(shiftPiece(b, 'd8', null).filter((p) => p === 'q')).toHaveLength(0)
  })
})

describe('calculator results', () => {
  it('shows evaluations from White’s view and lines in SAN', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
    const lines = toCalcLines(fen, [{ multipv: 2, depth: 20, cp: 50, pv: ['g1f1'] }, { multipv: 1, depth: 20, mate: 1, pv: ['d1d8'] }])
    expect(lines.map((l) => [l.rank, l.san, l.eval])).toEqual([[1, 'Rd8#', { mate: 1 }], [2, 'Kf1', { cp: 50 }]])
    const black = toCalcLines('6k1/5ppp/8/8/8/8/5PPP/3r2K1 b - - 0 1', [{ multipv: 1, depth: 20, cp: 300, pv: ['d1d2'] }])
    expect(black[0].eval).toEqual({ cp: -300 })
  })
  it('drops lines the engine sent with an illegal move', () => {
    expect(toCalcLines(START_FEN, [{ multipv: 1, depth: 1, cp: 0, pv: ['e2e5'] }])).toEqual([])
  })
  it('numbers the moves of a line', () => {
    expect(numberLine(START_FEN, ['e4', 'e5', 'Nf3'])).toBe('1. e4 e5 2. Nf3')
    expect(numberLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 7', ['e5', 'Nf3'])).toBe('7… e5 8. Nf3')
  })
})
