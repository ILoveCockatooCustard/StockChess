// Runs against the real Stockfish binary. Skipped when it has not been fetched.
import path from 'node:path'
import { Chess } from 'chess.js'
import { afterAll, describe, expect, it } from 'vitest'
import { EngineManager } from '../../src/main/engine-manager'
import { DEFAULT_BOTS } from '@shared/defaults'
import { Match } from '../../src/renderer/game/match'

const manager = new EngineManager(path.resolve(__dirname, '../../engines'), () => {})
const start = new Chess().fen()
afterAll(() => manager.disposeAll())

describe.skipIf(!manager.list().some((e) => e.available))('real Stockfish 17.1', () => {
  it('finds a forced mate', async () => {
    const r = await manager.search('analysis', { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', depth: 8 })
    expect(r).toMatchObject({ best: 'a1a8', lines: [{ mate: 1 }] })
  })
  it('returns an evaluation for every legal move', async () => {
    const r = await manager.search('analysis', { fen: start, depth: 3, multipv: 256 })
    expect(new Set(r!.lines.map((l) => l.pv[0])).size).toBe(20)
  })
  it('cancelled searches resolve to null and do not leak into the next one', async () => {
    const long = manager.search('white', { fen: start, movetime: 10_000 })
    await new Promise((r) => setTimeout(r, 150))
    const t = Date.now()
    manager.stop('white')
    const next = manager.search('white', { fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', depth: 6 })
    expect(await long).toBeNull()
    expect((await next)!.best).toBe('a1a8')
    expect(Date.now() - t).toBeLessThan(3000)
  })
  it('roles run independently', async () => {
    const a = manager.search('white', { fen: start, movetime: 400 })
    const b = manager.search('black', { fen: start, movetime: 400, limitElo: 1500 })
    manager.stop('analysis')
    expect((await a)!.best).toBeTruthy(); expect((await b)!.best).toBeTruthy()
  })
  it('reports no move in a finished position', async () => {
    expect((await manager.search('white', { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', depth: 3 }))!.best).toBeNull()
  })
  it('plays a long game against an ability bot, with abilities firing', async () => {
    // The player's side plays random legal moves: 100 moves each at most.
    const bot = { kind: 'bot' as const, bot: DEFAULT_BOTS.find((b) => b.id === 'sleeping-dragon')! }
    const m = new Match({ white: bot, black: { kind: 'human', name: 'Tester', avatar: 'builtin:fox' }, time: null, abilities: true, undo: 'off', hints: false, maxThinkMs: 100, speed: 20, appVersion: 'test' }, manager)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    m.start()
    await new Promise<void>((resolve, reject) => {
      const t = setInterval(() => {
        const v = m.getView()
        if (v.status === 'error') { clearInterval(t); reject(new Error(v.error)) }
        else if (v.status === 'over' || v.moves.length >= 200) { clearInterval(t); resolve() }
        else if (v.turn === 'b') {
          const moves = new Chess(v.fen).moves({ verbose: true })
          const mv = moves[Math.floor(random() * moves.length)]
          if (mv) m.playerMove(mv.from, mv.to, mv.promotion)
        }
      }, 20)
    })
    const v = m.getView()
    // Replay proves every move was legal.
    const replay = new Chess(); v.moves.forEach((x) => replay.move(x.san))
    expect(replay.fen()).toBe(v.fen)
    if (v.moves.length > 31) expect(v.effective.w?.unrestricted).toBe(true)
    m.dispose()
  }, 180_000)
})
