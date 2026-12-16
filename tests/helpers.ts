// Shared test doubles.
import { Chess } from 'chess.js'
import type { EngineApi, EngineRole, SearchRequest, SearchResult } from '@shared/engine-types'
import { BOT_SCHEMA_VERSION, botSchema, ruleSchema, type AbilityRule, type Bot } from '@shared/schema'
import { Match, type MatchConfig } from '../src/renderer/game/match'

/** Engine double. Play searches are answered by hand so tests control the ordering. */
export class FakeEngine implements EngineApi {
  pending: { role: EngineRole; req: SearchRequest; reply: (r: SearchResult | null) => void }[] = []
  evals = new Map<string, number>()
  /** Evaluation of any position without its own entry, from the side to move. */
  fallback: (c: Chess) => number = () => 0
  auto = false
  /** Simulates an engine that answers even after being told to stop. */
  ignoreStop = false
  search(role: EngineRole, req: SearchRequest): Promise<SearchResult | null> {
    const c = new Chess(req.fen)
    for (const m of req.moves ?? []) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    const first = c.moves({ verbose: true })[0]
    const result: SearchResult = { best: first?.lan ?? null, depth: 1, lines: first ? [{ multipv: 1, depth: 1, cp: this.evals.get(c.fen().split(' ')[0]) ?? this.fallback(c), pv: [first.lan] }] : [] }
    if (role === 'analysis' || this.auto) return Promise.resolve(result)
    return new Promise((reply) => this.pending.push({ role, req, reply }))
  }
  stop(role: EngineRole): void {
    if (this.ignoreStop) return
    this.pending = this.pending.filter((p) => { if (p.role === role) { p.reply(null); return false } return true })
  }
  answer(uci: string): void { this.pending.shift()!.reply({ best: uci, depth: 1, lines: [{ multipv: 1, depth: 1, cp: 0, pv: [uci] }] }) }
}

export const makeBot = (o: Partial<Bot> = {}): Bot => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, id: 'b', name: 'Bot', startingElo: 1800, sacrifice: 0, ...o })
export const makeRule = (r: Record<string, unknown>): AbilityRule => ruleSchema.parse(r)
export const human = { kind: 'human' as const, name: 'You', avatar: 'builtin:knight' }

export const until = async (f: () => boolean, ms = 4000): Promise<void> => {
  const t = Date.now()
  while (!f()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 5)) }
}

export const matchConfig = (o: Partial<MatchConfig> = {}): MatchConfig =>
  ({ mode: 'play', white: human, black: { kind: 'bot', bot: makeBot() }, time: null, abilities: true, undo: 'unlimited', hints: true, maxThinkMs: 1000, speed: 100, appVersion: 'test', ...o })

/** Plays a whole line, answering for the bot. */
export async function playLine(m: Match, e: FakeEngine, moves: string[]): Promise<void> {
  for (const uci of moves) {
    const n = m.getView().moves.length
    if (m.legalMoves().length) { if (!m.playerMove(uci.slice(0, 2), uci.slice(2, 4), uci[4])) throw new Error(`illegal ${uci}`) }
    else { await until(() => e.pending.length === 1); e.answer(uci) }
    await until(() => m.getView().moves.length === n + 1)
  }
}

/** Deterministic random numbers. */
export const seeded = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
