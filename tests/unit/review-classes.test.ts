// Review classes: brilliant, great, best, excellent, good, book, inaccuracy, mistake, miss, blunder.
import { Chess, type Move } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { analyseMoves, moveFacts, reviewClass, summarise, type MoveFacts, type MoveInput } from '@shared/analysis'
import { BOOK_LINES, bookPositions, isBookPosition } from '@shared/book'
import { parseMatch, parseUnfinished } from '@shared/migrations'
import { MOVE_CLASSES, SAVE_SCHEMA_VERSION } from '@shared/schema'
import { factsOf } from '../../src/renderer/game/review'

const play = (fen: string | undefined, ...sans: string[]): Move[] => {
  const c = new Chess(fen)
  for (const s of sans) c.move(s)
  return c.history({ verbose: true })
}
const facts = (f: Partial<MoveFacts> = {}): MoveFacts => ({ book: false, sacrifice: 0, legalMoves: 30, recapture: false, ...f })
const input = (m: Partial<MoveInput>): MoveInput => ({
  side: 'w', before: { eval: { cp: 0 }, best: 'e2e4', second: { cp: -10 } }, after: { eval: { cp: 0 } }, played: 'e2e4', facts: facts(), ...m
})

describe('opening book', () => {
  it('every line is legal', () => {
    expect(BOOK_LINES.length).toBeGreaterThan(100)
    expect(bookPositions().size).toBeGreaterThan(800)
  })
  it('knows main lines and transpositions, not odd moves', () => {
    const [e4, , nf3] = play(undefined, 'e4', 'e5', 'Nf3')
    expect(isBookPosition(e4.after, 1)).toBe(true)
    expect(isBookPosition(nf3.after, 3)).toBe(true)
    expect(isBookPosition(play(undefined, 'h4')[0].after, 1)).toBe(false)
    expect(isBookPosition(play(undefined, 'e4', 'e5', 'Ke2')[2].after, 3)).toBe(false)
    // 1.Nf3 d5 2.d4 reaches a Queen's pawn position from the book.
    expect(isBookPosition(play(undefined, 'Nf3', 'd5', 'd4')[2].after, 3)).toBe(true)
  })
  it('stops after the opening', () => {
    expect(isBookPosition(play(undefined, 'e4')[0].after, 41)).toBe(false)
  })
})

describe('move facts', () => {
  it('measures sacrifices on the destination square', () => {
    const [bxh7] = play('6k1/5ppp/8/8/8/3B4/8/6K1 w - - 0 1', 'Bxh7+')
    expect(moveFacts(bxh7, 1).sacrifice).toBe(2)
  })
  it('counts a piece left hanging elsewhere', () => {
    // The queen stops guarding the knight on d4, which the rook on d8 can then take.
    const [qa5] = play('3rk3/8/8/8/3N4/8/3Q4/6K1 w - - 0 1', 'Qa5')
    expect(moveFacts(qa5, 1).sacrifice).toBe(3)
  })
  it('finds no sacrifice in a quiet move or a fair trade', () => {
    const moves = play(undefined, 'e4', 'd5', 'exd5', 'Qxd5')
    expect(moveFacts(moves[0], 1).sacrifice).toBe(0)
    expect(moveFacts(moves[2], 3, moves[1]).sacrifice).toBe(0)
  })
  it('recognises recaptures and counts legal moves', () => {
    const moves = play(undefined, 'e4', 'd5', 'exd5', 'Qxd5')
    expect(moveFacts(moves[3], 4, moves[2]).recapture).toBe(true)
    expect(moveFacts(moves[2], 3, moves[1]).recapture).toBe(false)
    expect(moveFacts(moves[0], 1).legalMoves).toBe(20)
  })
  it('works out facts for a whole game, including from a set position', () => {
    const f = factsOf({ startFen: '6k1/5ppp/8/8/8/3B4/8/6K1 w - - 0 1', moves: [{ san: 'Bxh7+', uci: 'd3h7' }, { san: 'Kxh7', uci: 'g8h7' }] } as never)
    expect(f.map((x) => x.sacrifice)).toEqual([2, 0])
    expect(f[1].recapture).toBe(true)
    expect(f[0].book).toBe(false)
  })
})

describe('review classes', () => {
  it('marks book moves, unless they lose a lot', () => {
    expect(reviewClass(input({ facts: facts({ book: true }) })).cls).toBe('book')
    expect(reviewClass(input({ facts: facts({ book: true }), played: 'a2a3', after: { eval: { cp: -400 } } })).cls).not.toBe('book')
  })
  it('marks a sound sacrifice as brilliant', () => {
    expect(reviewClass(input({ facts: facts({ sacrifice: 3 }), after: { eval: { cp: 20 } } })).cls).toBe('brilliant')
    // Equal to the engine's choice without being it still counts when the loss is tiny.
    expect(reviewClass(input({ played: 'd2d4', facts: facts({ sacrifice: 3 }), after: { eval: { cp: -5 } } })).cls).toBe('brilliant')
  })
  it('does not call an unsound or unneeded sacrifice brilliant', () => {
    // Leaves the mover worse off.
    expect(reviewClass(input({ before: { eval: { cp: -300 }, best: 'e2e4' }, after: { eval: { cp: -300 } }, facts: facts({ sacrifice: 3 }) })).cls).toBe('best')
    // Loses too much.
    expect(reviewClass(input({ played: 'd2d4', facts: facts({ sacrifice: 3 }), after: { eval: { cp: -150 } } })).cls).not.toBe('brilliant')
    // Already winning, and the second choice wins too.
    expect(reviewClass(input({ before: { eval: { mate: 3 }, best: 'e2e4', second: { cp: 1200 } }, after: { eval: { mate: 2 } }, facts: facts({ sacrifice: 5 }) })).cls).toBe('best')
    // Too little material.
    expect(reviewClass(input({ facts: facts({ sacrifice: 1 }) })).cls).toBe('best')
  })
  it('a mating sacrifice is brilliant when nothing else wins', () => {
    expect(reviewClass(input({ before: { eval: { mate: 3 }, best: 'e2e4', second: { cp: 50 } }, after: { eval: { mate: 2 } }, facts: facts({ sacrifice: 9 }) })).cls).toBe('brilliant')
  })
  it('marks the only good move as great', () => {
    expect(reviewClass(input({ before: { eval: { cp: 0 }, best: 'e2e4', second: { cp: -250 } } })).cls).toBe('great')
    expect(reviewClass(input({ before: { eval: { cp: 0 }, best: 'e2e4', second: { cp: -40 } } })).cls).toBe('best')
  })
  it('a forced move or a plain recapture is not great', () => {
    const before = { eval: { cp: 0 }, best: 'e2e4', second: { cp: -900 } }
    expect(reviewClass(input({ before, facts: facts({ legalMoves: 1 }) })).cls).toBe('best')
    expect(reviewClass(input({ before, facts: facts({ recapture: true }) })).cls).toBe('best')
    expect(reviewClass(input({ before: { eval: { cp: 0 }, best: 'e2e4' } })).cls).toBe('best')
  })
  it('a miss gives back an opponent error; falling further is still a blunder', () => {
    const base = { side: 'w' as const, played: 'a2a3', prev: 'blunder' as const, earlier: { eval: { cp: 0 } }, before: { eval: { cp: 700 }, best: 'd1h5' } }
    expect(reviewClass(input({ ...base, after: { eval: { cp: 10 } } })).cls).toBe('miss')
    expect(reviewClass(input({ ...base, after: { eval: { cp: -400 } } })).cls).toBe('blunder')
    expect(reviewClass(input({ ...base, prev: 'good', after: { eval: { cp: 10 } } })).cls).toBe('blunder')
  })
  it('works for Black too', () => {
    expect(reviewClass(input({ side: 'b', before: { eval: { cp: 0 }, best: 'e7e5', second: { cp: 300 } }, played: 'e7e5', after: { eval: { cp: 0 } } })).cls).toBe('great')
  })
  it('without facts, only the loss classes are given', () => {
    const a = analyseMoves([{ eval: { cp: 0 }, best: 'e2e4', second: { cp: -500 } }, { eval: { cp: 0 } }], ['e2e4'])
    expect(a[0].cls).toBe('best')
  })
  it('summaries count every class', () => {
    const a = analyseMoves([{ eval: { cp: 0 }, best: 'e2e4' }, { eval: { cp: 0 } }], ['e2e4'], 'w', [facts({ book: true })])
    const s = summarise(a, 'w')
    expect(Object.keys(s.counts)).toEqual([...MOVE_CLASSES])
    expect(s.counts.book).toBe(1)
  })
})

describe('save format 3', () => {
  const match = {
    schemaVersion: 2, createdWith: '0.2.0', id: 'match_abc', date: '2026-12-18T10:00:00.000Z', mode: 'play',
    white: { name: 'You', avatar: 'builtin:knight', kind: 'human' }, black: { name: 'Bot', avatar: 'builtin:knight', kind: 'bot' },
    result: '1-0', reason: 'Checkmate', moves: [{ san: 'e4', uci: 'e2e4' }],
    analysis: [{ evalAfter: { cp: 20 }, cls: 'best', accuracy: 100, missed: false }]
  }
  it('upgrades a 0.2.0 match and keeps its review', () => {
    const r = parseMatch(match)
    expect(r.ok && r.value.schemaVersion).toBe(SAVE_SCHEMA_VERSION)
    expect(r.ok && r.migratedFrom).toBe(2)
    expect(r.ok && r.value.analysis?.[0].cls).toBe('best')
    expect(r.ok && r.value.analysisVersion).toBeUndefined()
  })
  it('accepts the new classes and refuses unknown ones', () => {
    expect(parseMatch({ ...match, schemaVersion: 3, analysisVersion: 2, analysis: [{ ...match.analysis[0], cls: 'brilliant' }] }).ok).toBe(true)
    expect(parseMatch({ ...match, schemaVersion: 3, analysis: [{ ...match.analysis[0], cls: 'genius' }] }).ok).toBe(false)
  })
  it('leaves a match from a newer StockChess alone', () => {
    const r = parseMatch({ ...match, schemaVersion: 4 })
    expect(!r.ok && r.reason).toBe('future')
  })
  it('refuses a version 2 unfinished match only for real faults', () => {
    const r = parseUnfinished({ schemaVersion: 2 })
    expect(!r.ok && r.error).not.toMatch(/No migration/)
  })
})
