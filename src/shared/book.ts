// Opening theory for the game review: main lines of common openings, written by hand.
// A move is a book move when the position it reaches appears in one of these lines,
// so transpositions count. Positions are compared without the move counters.
import { Chess } from 'chess.js'

export const BOOK_LINES: readonly string[] = [
  // Open games
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 O-O',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Nxe4 Re1 d5 Bxd5 Qxd5 Nc3',
  'e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 d5 Nb8',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 d3 b5 Bb3 d6 a4',
  'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4',
  'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8',
  'e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3 O-O O-O d6',
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 c3 Bd7 d4',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nb3 Bb6 a4 a6',
  'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5 d5 Bb5 Ne4',
  'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6',
  'e4 e5 Nf3 Nc6 Nc3 Nf6 d4 exd4 Nxd4 Bb4 Nxc6 bxc6 Bd3 d5',
  'e4 e5 Nf3 Nc6 c3 Nf6 d4 Nxe4 d5 Ne7',
  'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7',
  'e4 e5 Nf3 Nf6 d4 Nxe4 Bd3 d5 Nxe5 Nd7',
  'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7 Bc4 Be7 O-O O-O',
  'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7',
  'e4 e5 Nf3 d6 Bc4 Be7 d4 exd4 Nxd4',
  'e4 e5 Nf3 d6 Bc4 Nf6 d3 Be7 O-O O-O',
  'e4 e5 Nf3 d6 Nc3 Nf6 d4 Nbd7',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 d3 d6',
  'e4 e5 Nf3 Nc6 Nc3 Bc5 Nxe5 Nxe5 d4',
  'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5',
  'e4 e5 f4 exf4 Nf3 d6 d4 g5',
  'e4 e5 f4 Bc5 Nf3 d6 c3',
  'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7',
  'e4 e5 Nc3 Nf6 Bc4 Nc6 d3 Bb4',
  'e4 e5 Nc3 Nc6 Bc4 Bc5 Qg4',
  'e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3',
  'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2',
  'e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6',
  // Sicilian Defence
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h3 e5 Nde2 h5',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5 e6 Qd2 a6 O-O-O',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be2 Be7 O-O O-O f4 Nc6',
  'e4 c5 Nf3 d6 d4 cxd4 Qxd4 Nc6 Bb5 Bd7',
  'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5 Bxf6 gxf6 Nd5 f5',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Nc3 Bg7 Be3 Nf6 Bc4 O-O',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e6 Nc3 Qc7 Be3 a6 Qd2 Nf6 O-O-O',
  'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 e5',
  'e4 c5 Nf3 Nc6 Bb5 e6 O-O Nge7 Re1 a6',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3 Nf6 O-O Qc7 Qe2 d6',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Qd2 Nf6 O-O-O',
  'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6',
  'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6',
  'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 f4 e6 Nf3 Nge7 O-O O-O',
  'e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bb5 Nd4 O-O',
  'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7',
  // French Defence
  'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 O-O',
  'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5',
  'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3',
  'e4 e6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6',
  'e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6 Bb5 Bd6',
  'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6',
  'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3',
  'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O',
  'e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O',
  // Caro-Kann Defence
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Nf3 Ngf6 Nxf6+ Nxf6',
  'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3',
  'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4',
  'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7',
  'e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6',
  // Other replies to 1.e4
  'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6',
  'e4 d5 exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 a6',
  'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 c4 Nb6',
  'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6 f3 b5',
  'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3',
  'e4 g6 d4 Bg7 Nc3 d6 Be3 a6 Qd2 b5',
  'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6',
  'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4 dxe5 fxe5 Nc6',
  'e4 Nc6 d4 d5 Nc3 dxe4 d5 Ne5',
  // Queen's pawn: 1.d4 d5
  'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6',
  'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 O-O Qc2 Nbd7',
  'd4 d5 c4 e6 Nc3 Nf6 Nf3 Bb4 Bg5 h6',
  'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4 O-O e3 c5',
  'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O',
  'd4 d5 c4 e6 Nf3 Nf6 g3 Be7 Bg2 O-O O-O dxc4 Qc2 a6',
  'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6',
  'd4 d5 c4 dxc4 e4 e5 Nf3 exd4 Bxc4',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 Bg5 h6 Bh4 dxc4 e4 g5 Bg3 b5 Be2 Bb7',
  'd4 d5 c4 c6 cxd5 cxd5 Nc3 Nf6 Bf4 Nc6 e3 Bf5',
  'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3',
  'd4 d5 c4 Nc6 Nc3 dxc4 Nf3 Nf6 e4 Bg4',
  'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3',
  'd4 d5 Bf4 c5 e3 Nc6 c3 Nf6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3',
  'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6 Nbd2 Bd6 O-O O-O',
  'd4 d5 Nf3 Nf6 c4 e6 Nc3 Be7 Bf4 O-O',
  'd4 d5 Nc3 Nf6 Bg5 Nbd7 f3 c6 e4',
  // Indian defences: 1.d4 Nf6
  'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7',
  'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O',
  'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7',
  'd4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7 g3 Nc6',
  'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O Be3 e5 d5',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 h3 O-O Be3 e5 d5',
  'd4 Nf6 c4 g6 Nf3 Bg7 g3 O-O Bg2 d6 O-O Nbd7 Nc3 e5',
  'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5 Qd2',
  'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3 dxc4 Qxc4 O-O e4',
  'd4 Nf6 c4 g6 Nc3 d5 Bf4 Bg7 e3 O-O',
  'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O',
  'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 d6',
  'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+',
  'd4 Nf6 c4 d6 Nc3 e5 Nf3 Nbd7 e4',
  'd4 Nf6 Nf3 e6 Bg5 c5 e3 h6 Bh4',
  'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 h3',
  'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3',
  'd4 Nf6 Bf4 d5 e3 c5 c3 Nc6 Nd2 e6',
  'd4 Nf6 Bg5 Ne4 Bf4 c5 f3 Qa5+ c3 Nf6 d5',
  'd4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6',
  // Other replies to 1.d4
  'd4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6',
  'd4 f5 g3 Nf6 Bg2 e6 Nf3 d5 O-O Bd6 c4 c6',
  'd4 f5 c4 Nf6 Nc3 e6 Nf3 Bb4',
  'd4 e6 c4 b6 e4 Bb7 Nc3 Bb4',
  'd4 g6 c4 Bg7 Nc3 d6 e4 Nc6',
  // Flank openings
  'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7',
  'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4 Bg2 O-O O-O e4 Ne1',
  'c4 e5 g3 Nf6 Bg2 d5 cxd5 Nxd5 Nc3 Nb6',
  'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6 O-O O-O d4 cxd4 Nxd4',
  'c4 c5 Nf3 Nf6 Nc3 d5 cxd5 Nxd5 d4',
  'c4 Nf6 Nc3 e6 e4 d5 e5 d4',
  'c4 Nf6 Nc3 g6 e4 d6 d4 Bg7',
  'c4 Nf6 g3 e6 Bg2 d5 Nf3 Be7 O-O O-O',
  'c4 e6 Nc3 d5 d4 Nf6',
  'c4 c6 e4 d5 exd5 cxd5 d4 Nf6 Nc3',
  'Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O b3 c5',
  'Nf3 d5 c4 d4 b4 g6',
  'Nf3 d5 c4 c6 b3 Nf6 g3 Bf5 Bg2 e6',
  'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3 Nbd7',
  'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O d3 d6 e4 e5',
  'Nf3 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5',
  'Nf3 c5 c4 Nc6 Nc3 e5',
  'g3 d5 Bg2 Nf6 Nf3 c6 O-O Bg4',
  'f4 d5 Nf3 Nf6 e3 g6 b3 Bg7 Bb2 O-O Be2 c5',
  'f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5',
  'b3 e5 Bb2 Nc6 e3 d5 Bb5 Bd6',
  'b3 d5 Bb2 Nf6 e3 e6 Nf3 c5'
]

const MAX_BOOK_PLY = 40

/** A position without the move counters, so equal positions match. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ')

let cache: Set<string> | null = null

/** Every position reached by the book lines. Throws if a line is illegal, which a test checks. */
export function bookPositions(): Set<string> {
  if (cache) return cache
  const out = new Set<string>()
  for (const line of BOOK_LINES) {
    const c = new Chess()
    for (const san of line.split(' ')) {
      try { c.move(san) } catch { throw new Error(`Illegal book move ${san} in: ${line}`) }
      out.add(positionKey(c.fen()))
    }
  }
  cache = out
  return out
}

/** Whether a move reaching this position, at this half-move, follows opening theory. */
export function isBookPosition(fenAfter: string, ply: number): boolean {
  return ply <= MAX_BOOK_PLY && bookPositions().has(positionKey(fenAfter))
}
