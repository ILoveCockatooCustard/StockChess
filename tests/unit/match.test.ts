import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import type { EngineApi, EngineRole, SearchRequest, SearchResult } from '@shared/engine-types'
import { DEFAULT_COACHES } from '@shared/defaults'
import { BOT_SCHEMA_VERSION, botSchema, matchSchema, ruleSchema, type Bot } from '@shared/schema'
import { Match, type MatchConfig } from '../../src/renderer/game/match'

/** Engine double. Play searches are answered by hand so tests control the ordering. */
class FakeEngine implements EngineApi {
  pending: { role: EngineRole; req: SearchRequest; reply: (r: SearchResult | null) => void }[] = []
  evals = new Map<string, number>()
  auto = false
  /** Simulates an engine that answers even after being told to stop. */
  ignoreStop = false
  search(role: EngineRole, req: SearchRequest): Promise<SearchResult | null> {
    const c = new Chess(req.fen)
    for (const m of req.moves ?? []) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    const first = c.moves({ verbose: true })[0]
    const result: SearchResult = { best: first?.lan ?? null, depth: 1, lines: first ? [{ multipv: 1, depth: 1, cp: this.evals.get(c.fen().split(' ')[0]) ?? 0, pv: [first.lan] }] : [] }
    if (role === 'analysis' || this.auto) return Promise.resolve(result)
    return new Promise((reply) => this.pending.push({ role, req, reply }))
  }
  stop(role: EngineRole): void {
    if (this.ignoreStop) return
    this.pending = this.pending.filter((p) => { if (p.role === role) { p.reply(null); return false } return true })
  }
  answer(uci: string): void { this.pending.shift()!.reply({ best: uci, depth: 1, lines: [{ multipv: 1, depth: 1, cp: 0, pv: [uci] }] }) }
}

const bot = (o: Partial<Bot> = {}): Bot => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, id: 'b', name: 'Bot', startingElo: 1800, sacrifice: 0, ...o })
const human = { kind: 'human' as const, name: 'You', avatar: 'builtin:knight' }
const until = async (f: () => boolean, ms = 4000) => {
  const t = Date.now()
  while (!f()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 5)) }
}
let match: Match | null = null
const start = (engine: FakeEngine, o: Partial<MatchConfig> = {}) => {
  match = new Match({ mode: 'play', white: human, black: { kind: 'bot', bot: bot() }, time: null, abilities: true, undo: 'unlimited', hints: true, maxThinkMs: 1000, speed: 100, appVersion: 'test', ...o }, engine, { rng: () => 0.5 })
  match.start()
  return match
}
afterEach(() => { match?.dispose(); match = null })

describe('match', () => {
  it('rejects illegal and out-of-turn moves', async () => {
    const e = new FakeEngine(); const m = start(e)
    expect(m.playerMove('e2', 'e5')).toBe(false)
    expect(m.playerMove('e7', 'e5')).toBe(false)
    expect(m.playerMove('e2', 'e4')).toBe(true)
    expect(m.playerMove('d2', 'd4')).toBe(false)
    await until(() => e.pending.length === 1)
    e.answer('e7e5')
    await until(() => m.getView().moves.length === 2)
    expect(m.getView().turn).toBe('w')
  })

  it('discards late engine answers after undo', async () => {
    const e = new FakeEngine(); e.ignoreStop = true
    const m = start(e)
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    expect(m.undo()).toBe(true)
    e.answer('e7e5')
    await new Promise((r) => setTimeout(r, 50))
    expect(m.getView()).toMatchObject({ moves: [], turn: 'w' })
    m.playerMove('d2', 'd4')
    await until(() => e.pending.length === 1)
    e.answer('d7d5')
    await until(() => m.getView().moves.length === 2)
    expect(m.getView().moves.map((x) => x.san)).toEqual(['d4', 'd5'])
  })

  it('discards late engine answers after resignation', async () => {
    const e = new FakeEngine(); e.ignoreStop = true
    const m = start(e)
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    m.resign(); e.answer('e7e5')
    await new Promise((r) => setTimeout(r, 50))
    expect(m.getView()).toMatchObject({ status: 'over', result: { result: '0-1', reason: 'Resignation' } })
    expect(m.getView().moves).toHaveLength(1)
  })

  it('reports an illegal engine move instead of playing it, and can retry', async () => {
    const e = new FakeEngine(); const m = start(e)
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    e.answer('e7e2')
    await until(() => m.getView().status === 'error')
    expect(m.getView().moves).toHaveLength(1)
    m.retry()
    await until(() => e.pending.length === 1)
    e.answer('e7e5')
    await until(() => m.getView().moves.length === 2)
  })

  it('changes engine requests when an ability fires, and undo restores the rating', async () => {
    const e = new FakeEngine()
    const b = bot({ abilities: [ruleSchema.parse({ id: 'c', trigger: { type: 'playerChecks' }, actions: [{ type: 'decreaseElo', value: 300 }] })] })
    const m = start(e, { black: { kind: 'bot', bot: b } })
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    expect(e.pending[0].req.limitElo).toBe(1800)
    e.answer('f7f6')
    await until(() => m.getView().moves.length === 2)
    m.playerMove('d1', 'h5')
    await until(() => e.pending.length === 1)
    expect(e.pending[0].req.limitElo).toBe(1500)
    expect(m.getView().activations).toHaveLength(1)
    m.undo()
    expect(m.getView().effective.b?.elo).toBe(1800)
    expect(m.getView().activations).toHaveLength(0)
  })

  it('a blunder found by evaluation strengthens the bot before it replies', async () => {
    const e = new FakeEngine()
    const b = bot({ abilities: [ruleSchema.parse({ id: 'f', trigger: { type: 'playerBlunder' }, actions: [{ type: 'increaseElo', value: 300 }] })] })
    const after = new Chess(); after.move('g4')
    e.evals.set(after.fen().split(' ')[0], 700) // good for Black, who is to move
    const m = start(e, { black: { kind: 'bot', bot: b } })
    m.playerMove('g2', 'g4')
    await until(() => e.pending.length === 1)
    expect(e.pending[0].req.limitElo).toBe(2100)
    expect(m.getView().moves[0].cls).toBe('blunder')
  })

  it('pausing does not repeat turn-start abilities and freezes the clock', async () => {
    const e = new FakeEngine()
    const b = bot({ abilities: [ruleSchema.parse({ id: 'n', trigger: { type: 'moveNumber', n: 1 }, actions: [{ type: 'increaseElo', value: 100 }] })] })
    const m = start(e, { black: { kind: 'bot', bot: b }, time: { baseMs: 60_000, incMs: 0, label: '1+0' } })
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    m.pause()
    const clock = m.getView().clocks!.b
    await new Promise((r) => setTimeout(r, 150))
    expect(m.getView().clocks!.b).toBe(clock)
    expect(m.playerMove('e7', 'e5')).toBe(false)
    m.resume()
    await until(() => e.pending.length === 1)
    expect(m.getView().effective.b?.elo).toBe(1900)
    expect(m.getView().activations.map((a) => a.ply)).toEqual([2]) // Black's first move
    expect(m.getView().moves[0].cls).toBeDefined()
  })

  it('handles promotion, checkmate, stalemate and flag fall', async () => {
    const e = new FakeEngine()
    let m = start(e, { startFen: '7k/P7/6K1/8/8/8/8/8 w - - 0 1' })
    expect(m.playerMove('a7', 'a8')).toBe(false) // promotion piece is mandatory
    expect(m.playerMove('a7', 'a8', 'q')).toBe(true)
    expect(m.getView().result).toMatchObject({ result: '1-0', reason: 'Checkmate' })
    m.dispose()
    m = start(e, { startFen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1' })
    m.playerMove('f1', 'f7')
    expect(m.getView().result).toMatchObject({ result: '1/2-1/2', reason: 'Stalemate' })
    m.dispose()
    m = start(e, { time: { baseMs: 120, incMs: 0, label: 'x' } })
    await until(() => m.getView().status === 'over')
    expect(m.getView().result).toMatchObject({ result: '0-1', reason: 'Time out' })
  })

  it('en passant and castling are available', () => {
    const e = new FakeEngine()
    let m = start(e, { startFen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 1' })
    expect(m.playerMove('e5', 'd6')).toBe(true)
    expect(m.getView().moves[0].captured).toBe('p')
    m.dispose()
    m = start(e, { startFen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1' })
    expect(m.playerMove('e1', 'g1')).toBe(true)
    expect(m.getView().moves[0].san).toBe('O-O')
  })

  it('gives hints, coaches, and produces a valid record', async () => {
    const e = new FakeEngine(); const m = start(e, { coach: DEFAULT_COACHES[0] })
    expect(m.getView().coach).not.toBeNull()
    await m.requestHint()
    expect(m.getView()).toMatchObject({ hintsUsed: 1, hint: { from: 'a2' } })
    m.playerMove('e2', 'e4'); m.resign()
    expect(matchSchema.safeParse(m.record()).success).toBe(true)
  })

  it('bot battles run to completion unattended', async () => {
    const e = new FakeEngine(); e.auto = true
    const m = start(e, { mode: 'battle', white: { kind: 'bot', bot: bot({ id: 'a' }) }, maxPlies: 30 })
    await until(() => m.getView().status === 'over', 20_000)
    expect(m.getView().result).not.toBeNull()
    expect(m.getView().error).toBeUndefined()
  })
})
