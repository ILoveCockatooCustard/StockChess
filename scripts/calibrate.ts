// Plays bots against each other with the real engine to check two things: that the
// simulated ratings (below 1320) are ordered and join Stockfish's native range, and how
// far style, deliberate mistakes and thinking time move a bot away from its label.
// Usage: npm run calibrate -- [games per pairing] [plain | native | time | style | classic]
import os from 'node:os'
import path from 'node:path'
import { Chess } from 'chess.js'
import { EngineManager } from '../src/main/engine-manager'
import { DEFAULT_BOTS } from '../src/shared/defaults'
import { effective, initialAbilityState } from '../src/shared/rules'
import { botSchema, BOT_SCHEMA_VERSION, type Bot } from '../src/shared/schema'
import { chooseMove } from '../src/shared/strength'
import { material } from '../src/shared/tactics'

const games = Number(process.argv[2] ?? 40)
const filter = process.argv[3] ?? ''
const enginesDir = path.resolve('engines')
const START = new Chess().fen()

interface Player { elo: number; label?: string; movetime?: number; bot?: Partial<Bot> }

async function play(m: EngineManager, white: Player, black: Player): Promise<number> {
  const sides = [white, black]
  const bots = sides.map((p, i) => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, id: `b${i}`, name: 'x', startingElo: p.elo, sacrifice: 0, ...p.bot }))
  const chess = new Chess()
  const moves: string[] = []
  while (!chess.isGameOver() && moves.length < 240) {
    const i = chess.turn() === 'w' ? 0 : 1
    const r = await chooseMove({
      engine: m, role: i ? 'black' : 'white', bot: bots[i], eff: effective(bots[i], initialAbilityState()),
      startFen: START, moves, history: [], chess, movetime: sides[i].movetime ?? 60
    })
    moves.push(chess.move({ from: r!.uci.slice(0, 2), to: r!.uci.slice(2, 4), promotion: r!.uci[4] }).lan)
  }
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 0 : 1
  if (chess.isGameOver()) return 0.5
  const diff = material(chess, 'w') - material(chess, 'b')
  return diff > 4 ? 1 : diff < -4 ? 0 : 0.5
}

const gap = (p: number): number => -400 * Math.log10(1 / Math.min(0.995, Math.max(0.005, p)) - 1)

async function pairing(a: Player, b: Player): Promise<void> {
  const results: number[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.max(1, Math.floor(os.availableParallelism() / 2)) }, async () => {
    const m = new EngineManager(enginesDir, () => {})
    m.configure('stockfish-17.1', { threads: 1, hashMb: 16 })
    while (next < games) {
      const g = next++
      results.push(g % 2 ? 1 - (await play(m, b, a)) : await play(m, a, b))
    }
    m.disposeAll()
  }))
  const p = results.reduce((x, y) => x + y, 0) / games
  const se = Math.sqrt(results.reduce((s, r) => s + (r - p) ** 2, 0) / Math.max(1, games - 1) / games)
  const name = (x: Player) => `${x.elo}${x.label ? ` (${x.label})` : ''}`
  // 95% interval from the normal approximation of the mean score.
  console.log(`${name(a)} vs ${name(b)}: score ${(p * 100).toFixed(1)}%, label gap ${a.elo - b.elo}, measured ${gap(p).toFixed(0)} [${gap(p - 1.96 * se).toFixed(0)}, ${gap(p + 1.96 * se).toFixed(0)}], ${games} games`)
}

const plain = ([[1319, 1320], [1200, 1320], [1000, 1320], [1200, 1000], [1000, 800], [800, 600], [600, 400], [400, 200], [200, 100]] as const)
  .map(([a, b]): [Player, Player] => [{ elo: a }, { elo: b }])
const native: [Player, Player][] = [[{ elo: 1500 }, { elo: 1320 }], [{ elo: 1800 }, { elo: 1500 }]]
const time: [Player, Player][] = [[{ elo: 1320, label: '600 ms', movetime: 600 }, { elo: 1320, label: '60 ms' }]]
const style = [1000, 1600].flatMap((elo): [Player, Player][] => [
  [{ elo, label: 'aggressive 90, sacrifices 85, risk 85', bot: { aggressiveness: 90, sacrifice: 85, riskTolerance: 85 } }, { elo }],
  [{ elo, label: '10% blunders, 20% mistakes', bot: { blunderProbability: 10, mistakeProbability: 20 } }, { elo }]
])

// Each built-in classic bot against a plain bot of the same rating: its style must not move it off its label.
// Openings are left out because this harness does not pass the game history to the book.
const classic = DEFAULT_BOTS.filter((b) => b.classic && !b.unrestricted).map((b): [Player, Player] => [
  { elo: b.startingElo, label: b.name, bot: { aggressiveness: b.aggressiveness, sacrifice: b.sacrifice, riskTolerance: b.riskTolerance, maxSeverity: b.maxSeverity } }, { elo: b.startingElo }
])

void (async () => {
  const sets = { plain, native, time, style, classic }
  for (const [name, pairs] of Object.entries(sets)) if (!filter || filter === name) for (const [a, b] of pairs) await pairing(a, b)
  process.exit(0)
})()
