import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BOTS } from '@shared/defaults'
import type { SearchRequest } from '@shared/engine-types'
import { matchSchema } from '@shared/schema'
import { REVIEW_SEARCH, analyseGame, fromPgn, positionsOf, toPgn } from '../../src/renderer/game/review'
import { recordResult, roundRobin, standings } from '../../src/renderer/game/tournament'

describe('tournaments', () => {
  it('every pair meets once per cycle with balanced colours', () => {
    for (const n of [3, 4, 5, 6, 7]) {
      const ids = Array.from({ length: n }, (_, i) => `b${i}`)
      const one = roundRobin(ids, 1)
      expect(one).toHaveLength((n * (n - 1)) / 2)
      expect(new Set(one.map((p) => [p.white, p.black].sort().join())).size).toBe(one.length)
      const two = roundRobin(ids, 2)
      for (const id of ids) expect(two.filter((p) => p.white === id)).toHaveLength(n - 1)
    }
  })
  it('scores wins, draws and losses', () => {
    const t = standings(['a', 'b', 'c'], [{ white: 'a', black: 'b', winner: 'w' }, { white: 'b', black: 'c', winner: null }, { white: 'c', black: 'a', winner: 'b' }])
    expect(t.map((s) => [s.id, s.points])).toEqual([['a', 2], ['b', 0.5], ['c', 0.5]])
  })
  it('accumulates the leaderboard without mutating it', () => {
    const [a, b] = DEFAULT_BOTS
    const one = recordResult({}, a, b, 'w', { w: 3, b: 1 })
    const two = recordResult(one, b, a, null, { w: 0, b: 2 })
    expect(one[a.id]).toMatchObject({ wins: 1, draws: 0, activations: 3 })
    expect(two[a.id]).toMatchObject({ wins: 1, draws: 1, activations: 5 })
    expect(two[b.id]).toMatchObject({ losses: 1, draws: 1, activations: 1 })
  })
})

describe('PGN and review', () => {
  const PGN = '[Event "X"]\n[White "Ann \\"A\\""]\n[Black "Bob"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n'
  it('imports, validates and round-trips', () => {
    const m = fromPgn(PGN, '0.1.0')
    expect(matchSchema.safeParse(m).success).toBe(true)
    expect(m).toMatchObject({ result: '0-1', black: { name: 'Bob' } })
    expect(positionsOf(m)).toHaveLength(5)
    expect(fromPgn(toPgn(m), '0.1.0').moves).toEqual(m.moves)
  })
  it('keeps custom start positions', () => {
    const fen = '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'
    const m = fromPgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. Qf8# 1-0`, '0.1.0')
    expect(m.startFen).toBe(fen)
    expect(fromPgn(toPgn(m), '0.1.0').startFen).toBe(fen)
  })
  it('rejects garbage', () => {
    expect(() => fromPgn('1. e4 Ke4', '0.1.0')).toThrow()
    expect(() => fromPgn('', '0.1.0')).toThrow()
  })
  it('grades a game and can be cancelled', async () => {
    const m = fromPgn(PGN, '0.1.0')
    const engine = { stop: () => {}, search: async (_: unknown, q: { fen: string }) => { const best = new Chess(q.fen).moves({ verbose: true })[0].lan; return { best, depth: 1, lines: [{ multipv: 1, depth: 1, cp: 0, pv: [best] }] } } }
    const a = await analyseGame(m, engine as never, () => {}, () => false)
    expect(a).toHaveLength(4)
    expect(a![3].accuracy).toBeCloseTo(100, 0)
    expect(await analyseGame(m, engine as never, () => {}, () => true)).toBeNull()
  })
  it('asks for a repeatable search: one thread, no time limit, memory cleared once at the start', async () => {
    const m = fromPgn(PGN, '0.1.0')
    const seen: SearchRequest[] = []
    const engine = { stop: () => {}, search: async (_: unknown, q: SearchRequest) => { seen.push(q); const best = new Chess(q.fen).moves({ verbose: true })[0].lan; return { best, depth: 1, lines: [{ multipv: 1, depth: 1, cp: 0, pv: [best] }] } } }
    for (let run = 0; run < 2; run++) {
      seen.length = 0
      await analyseGame(m, engine as never, () => {}, () => false)
      expect(seen.length).toBeGreaterThan(2)
      expect(seen.map((q) => q.newGame)).toEqual([true, ...seen.slice(1).map(() => false)])
      for (const q of seen) {
        expect(q).toMatchObject({ ...REVIEW_SEARCH })
        expect(q.movetime).toBeUndefined()
      }
    }
  })
})
