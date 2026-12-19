// The full review against the real Stockfish: classes on famous games, and how long it takes.
// Skipped when the engine has not been fetched.
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { analyseMoves, type PositionEval } from '@shared/analysis'
import type { MatchRecord, MoveAnalysis } from '@shared/schema'
import { EngineManager } from '../../src/main/engine-manager'
import { analyseGame, factsOf, fromPgn, positionsOf } from '../../src/renderer/game/review'

const manager = new EngineManager(path.resolve(__dirname, '../../engines'), () => {})
afterAll(() => manager.disposeAll())

const LEGAL = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0'
// Morphy against the Duke of Brunswick and Count Isouard, Paris 1858.
const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'

const review = async (pgn: string): Promise<{ m: MatchRecord; a: MoveAnalysis[]; ms: number }> => {
  const m = fromPgn(pgn, 'test')
  const t = performance.now()
  const a = await analyseGame(m, manager, () => {}, () => false)
  return { m, a: a!, ms: performance.now() - t }
}
const at = (m: MatchRecord, a: MoveAnalysis[], san: string, from = 0) => a[m.moves.findIndex((x, i) => i >= from && x.san === san)].cls

describe.skipIf(!manager.list().some((e) => e.available))('review with real Stockfish', () => {
  it("Légal's trap: book opening, a brilliant queen sacrifice, a blunder", async () => {
    const { m, a } = await review(LEGAL)
    expect(a.slice(0, 4).map((x) => x.cls)).toEqual(['book', 'book', 'book', 'book'])
    expect(at(m, a, 'Nxe5')).toBe('brilliant')
    expect(at(m, a, 'Bxd1')).toMatch(/mistake|blunder/)
  }, 60_000)

  it("Morphy's Opera Game: the final queen sacrifice is brilliant and White plays no errors", async () => {
    const { m, a, ms } = await review(OPERA)
    expect(at(m, a, 'e4')).toBe('book')
    expect(at(m, a, 'Qb8+')).toBe('brilliant')
    const white = a.filter((_, i) => i % 2 === 0).map((x) => x.cls)
    expect(white).not.toContain('blunder')
    expect(white).not.toContain('mistake')
    // Two lines to depth 16 on one thread, plus the rule-based facts: well under a second a position.
    expect(ms / (m.moves.length + 1)).toBeLessThan(900)
    console.log(`Opera Game: ${m.moves.length} moves reviewed in ${(ms / 1000).toFixed(1)} s; ${m.moves.map((x, i) => `${x.san} ${a[i].cls}`).join(', ')}`)
  }, 120_000)

  // Players reported grades changing when they pressed Analyse again.
  it('gives the same grades and evaluations every time the same game is reviewed', async () => {
    const runs = [await review(OPERA), await review(OPERA), await review(OPERA)]
    const grades = runs.map((r) => r.a.map((x) => `${x.cls} ${JSON.stringify(x.evalAfter)} ${x.best ?? ''}`))
    expect(grades[1]).toEqual(grades[0])
    expect(grades[2]).toEqual(grades[0])
  }, 180_000)

  // A new EngineManager is a new Stockfish process, as after restarting the game.
  it('gives the same grades in a new engine process with very different engine settings', async () => {
    const grades = (a: MoveAnalysis[]) => a.map((x) => `${x.cls} ${JSON.stringify(x.evalAfter)} ${x.best ?? ''}`)
    const base = grades((await review(OPERA)).a)
    for (const options of [{ threads: 8, hashMb: 16 }, { threads: 1, hashMb: 1024 }]) {
      const other = new EngineManager(path.resolve(__dirname, '../../engines'), () => {})
      try {
        other.configure(other.list()[0].id, options)
        // Play and live hints use the same process and the player's settings first.
        await other.search('analysis', { fen: positionsOf(fromPgn(LEGAL, 'test'))[9], movetime: 300 })
        const m = fromPgn(OPERA, 'test')
        const a = await analyseGame(m, other, () => {}, () => false)
        expect(grades(a!)).toEqual(base)
      } finally { other.disposeAll() }
    }
  }, 180_000)

  // Both stop at depth 16, usually before the time limit, so two lines cost about twice as much.
  it('takes at most two and a half times as long as the single-line review of 0.2.0', async () => {
    const m = fromPgn(OPERA, 'test')
    const fens = positionsOf(m)
    const t = performance.now()
    const out: PositionEval[] = []
    for (const fen of fens) {
      const r = await manager.search('analysis', { fen, depth: 16, movetime: 400 })
      out.push({ eval: r?.lines[0]?.cp !== undefined ? { cp: r.lines[0].cp } : { cp: 0 }, best: r?.best ?? undefined })
    }
    analyseMoves(out, m.moves.map((x) => x.uci))
    const old = performance.now() - t
    const { ms } = await review(OPERA)
    console.log(`0.2.0 settings ${(old / 1000).toFixed(1)} s, 0.2.1 ${(ms / 1000).toFixed(1)} s`)
    expect(ms).toBeLessThan(old * 2.5)
  }, 180_000)

  // Measured against the 0.45 s a position that 0.2.1 allowed the engine, not a fixed time for a game:
  // GitHub's runners are about twice as slow as a desktop PC.
  it('the rule-based facts cost little next to the search', () => {
    const m = fromPgn(OPERA, 'test')
    factsOf(m) // builds the opening book once, as the first review does
    const t = performance.now()
    for (let i = 0; i < 10; i++) factsOf(m)
    const perMove = (performance.now() - t) / 10 / m.moves.length
    console.log(`Facts: ${perMove.toFixed(2)} ms a move`)
    expect(perMove).toBeLessThan(450 * 0.05)
  })
})
