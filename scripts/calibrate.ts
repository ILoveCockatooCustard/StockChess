// Plays bots of different ratings against each other with the real engine, to check
// that simulated Elo (below 1320) is ordered and joins up with Stockfish's native Elo.
// Usage: npm run calibrate -- [games per pairing]
import path from 'node:path'
import { Chess } from 'chess.js'
import { EngineManager } from '../src/main/engine-manager'
import { effective, initialAbilityState } from '../src/shared/rules'
import { botSchema } from '../src/shared/schema'
import { chooseMove } from '../src/shared/strength'
import { material } from '../src/shared/tactics'

const games = Number(process.argv[2] ?? 40)
const enginesDir = path.resolve('engines')
const START = new Chess().fen()

async function play(m: EngineManager, whiteElo: number, blackElo: number): Promise<number> {
  const bots = [whiteElo, blackElo].map((startingElo, i) => botSchema.parse({ schemaVersion: 1, id: `b${i}`, name: 'x', startingElo, sacrifice: 0 }))
  const chess = new Chess()
  const moves: string[] = []
  while (!chess.isGameOver() && moves.length < 240) {
    const i = chess.turn() === 'w' ? 0 : 1
    const r = await chooseMove({
      engine: m, role: i ? 'black' : 'white', bot: bots[i], eff: effective(bots[i], initialAbilityState()),
      startFen: START, moves, history: [], chess, movetime: 60
    })
    moves.push(chess.move({ from: r!.uci.slice(0, 2), to: r!.uci.slice(2, 4), promotion: r!.uci[4] }).lan)
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 0 : 1
  if (chess.isGameOver()) return 0.5
  const diff = material(chess, 'w') - material(chess, 'b')
  return diff > 4 ? 1 : diff < -4 ? 0 : 0.5
}

async function pairing(a: number, b: number): Promise<void> {
  const workers = 5
  let score = 0
  let next = 0
  await Promise.all(Array.from({ length: workers }, async () => {
    const m = new EngineManager(enginesDir, () => {})
    m.configure('stockfish-17.1', { threads: 1, hashMb: 16 })
    while (next < games) {
      const g = next++
      // Await first: "score += await ..." would lose updates between workers.
      const result = g % 2 ? 1 - (await play(m, b, a)) : await play(m, a, b)
      score += result
    }
    m.disposeAll()
  }))
  const p = Math.min(0.99, Math.max(0.01, score / games))
  const expected = 1 / (1 + 10 ** ((b - a) / 400))
  console.log(`${a} vs ${b}: score ${(p * 100).toFixed(0)}% (expected ${(expected * 100).toFixed(0)}%), measured gap ${Math.round(-400 * Math.log10(1 / p - 1))}`)
}

void (async () => {
  for (const [a, b] of [[1319, 1320], [1200, 1320], [1200, 1000], [1000, 800], [800, 600], [600, 400], [400, 200], [200, 100]]) await pairing(a, b)
  process.exit(0)
})()
