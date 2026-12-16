// A small hand-written opening book: used for bot preferences and for naming openings.
export interface Opening { id: string; name: string; side: 'w' | 'b'; moves: string[] }

const o = (id: string, name: string, side: 'w' | 'b', line: string): Opening => ({ id, name, side, moves: line.split(' ') })

export const OPENINGS: Opening[] = [
  o('italian', 'Italian Game', 'w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'),
  o('ruy-lopez', 'Ruy Lopez', 'w', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'),
  o('scotch', 'Scotch Game', 'w', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'),
  o('kings-gambit', "King's Gambit", 'w', 'e4 e5 f4 exf4 Nf3'),
  o('vienna', 'Vienna Game', 'w', 'e4 e5 Nc3 Nf6 f4'),
  o('danish', 'Danish Gambit', 'w', 'e4 e5 d4 exd4 c3 dxc3 Bc4'),
  o('queens-gambit', "Queen's Gambit", 'w', 'd4 d5 c4 e6 Nc3 Nf6 Bg5'),
  o('london', 'London System', 'w', 'd4 d5 Bf4 Nf6 e3 e6 Nf3'),
  o('catalan', 'Catalan Opening', 'w', 'd4 Nf6 c4 e6 g3 d5 Bg2'),
  o('english', 'English Opening', 'w', 'c4 e5 Nc3 Nf6 g3'),
  o('reti', 'Réti Opening', 'w', 'Nf3 d5 c4 e6 g3'),
  o('wayward-queen', 'Wayward Queen Attack', 'w', 'e4 e5 Qh5 Nc6 Bc4'),
  o('bongcloud', 'Bongcloud Attack', 'w', 'e4 e5 Ke2'),
  o('sicilian', 'Sicilian Defence', 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'),
  o('dragon', 'Sicilian Dragon', 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'),
  o('french', 'French Defence', 'b', 'e4 e6 d4 d5 Nc3 Nf6'),
  o('caro-kann', 'Caro-Kann Defence', 'b', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'),
  o('scandinavian', 'Scandinavian Defence', 'b', 'e4 d5 exd5 Qxd5 Nc3 Qa5'),
  o('petrov', 'Petrov Defence', 'b', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'),
  o('kings-indian', "King's Indian Defence", 'b', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'),
  o('nimzo', 'Nimzo-Indian Defence', 'b', 'd4 Nf6 c4 e6 Nc3 Bb4'),
  o('slav', 'Slav Defence', 'b', 'd4 d5 c4 c6 Nf3 Nf6'),
  o('dutch', 'Dutch Defence', 'b', 'd4 f5 g3 Nf6 Bg2 e6'),
  o('qgd', "Queen's Gambit Declined", 'b', 'd4 d5 c4 e6 Nc3 Nf6')
]

/** Next SAN from a preferred line that the game has followed so far, if any. */
export function bookMove(preferred: string[], history: string[], side: 'w' | 'b', rng: () => number): string | null {
  const options = OPENINGS.filter(
    (op) => op.side === side && preferred.includes(op.id) && op.moves.length > history.length &&
      history.every((san, i) => san === op.moves[i])
  )
  return options.length ? options[Math.floor(rng() * options.length)].moves[history.length] : null
}

/** Openings recognisable before the usual four half-moves. */
const RECOGNISED_AFTER: Record<string, number> = { english: 1, sicilian: 2, french: 2, 'caro-kann': 2, scandinavian: 2, dutch: 2, bongcloud: 3, 'wayward-queen': 3, 'kings-gambit': 3, vienna: 3 }

/** Name of the opening whose characteristic moves have all been played. */
export function nameOpening(history: string[]): string | null {
  let best: { name: string; len: number } | null = null
  for (const op of OPENINGS) {
    let len = 0
    while (len < op.moves.length && history[len] === op.moves[len]) len++
    if (len >= Math.min(op.moves.length, RECOGNISED_AFTER[op.id] ?? 4) && len > (best?.len ?? 0)) best = { name: op.name, len }
  }
  return best?.name ?? null
}
