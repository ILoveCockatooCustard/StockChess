// The move calculator against the real Stockfish. Skipped when the engine has not been fetched.
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { EngineManager } from '../../src/main/engine-manager'
import { CALC_DEPTHS, calculate, type CalcDepth } from '../../src/renderer/game/calculator'

const dir = path.resolve(__dirname, '../../engines')
const manager = new EngineManager(dir, () => {})
afterAll(() => manager.disposeAll())

// A middlegame with many reasonable moves: Queen's Gambit Declined after 7 moves.
const MIDDLEGAME = 'r1bq1rk1/pp1nbppp/2p1pn2/3p2B1/2PP4/2NBPN2/PP3PPP/R2QK2R w KQ - 0 8'

describe.skipIf(!manager.list().some((e) => e.available))('move calculator with real Stockfish', () => {
  it('finds a back-rank mate in one', async () => {
    const r = await calculate(manager, '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 3, 'quick')
    expect(r![0]).toMatchObject({ san: 'Rd8#', eval: { mate: 1 } })
  }, 60_000)

  it('finds a mate for Black, with the evaluation from White’s view', async () => {
    // A rook ladder: the rook on b2 holds the second rank, so 1... Ra1 is mate.
    const r = await calculate(manager, 'k7/8/8/8/8/r7/1r6/7K b - - 0 1', 1, 'quick')
    expect(r![0]).toMatchObject({ san: 'Ra1#', eval: { mate: -1 } })
  }, 60_000)

  it('gives distinct lines, best first, each starting with its move', async () => {
    const r = (await calculate(manager, MIDDLEGAME, 3, 'quick'))!
    expect(r).toHaveLength(3)
    expect(new Set(r.map((l) => l.uci)).size).toBe(3)
    expect(r.map((l) => l.rank)).toEqual([1, 2, 3])
    for (const l of r) expect(l.line[0]).toBe(l.san)
  }, 60_000)

  it('gives the same answer in a new engine process with different engine settings', async () => {
    const a = await calculate(manager, MIDDLEGAME, 3, 'quick')
    const other = new EngineManager(dir, () => {})
    try {
      other.configure(other.list()[0].id, { threads: 8, hashMb: 16 })
      await other.search('analysis', { fen: MIDDLEGAME, movetime: 200 })
      expect(await calculate(other, MIDDLEGAME, 3, 'quick')).toEqual(a)
    } finally { other.disposeAll() }
  }, 120_000)

  it('each depth finishes in reasonable time in a middlegame', async () => {
    const times: Partial<Record<CalcDepth, number>> = {}
    for (const level of Object.keys(CALC_DEPTHS) as CalcDepth[]) {
      const t = performance.now()
      const r = await calculate(manager, MIDDLEGAME, 3, level)
      times[level] = performance.now() - t
      expect(r![0].depth).toBeGreaterThan(0)
    }
    console.log(`Calculator, three lines: ${Object.entries(times).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)} s`).join(', ')}`)
    // The engine's watchdog stops a search after 70 s.
    expect(times.deep!).toBeLessThan(60_000)
  }, 240_000)
})
