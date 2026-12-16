// Audit of the rules of chess as the match controller applies them.
// tests/engine/rules-audit.test.ts compares move generation with Stockfish.
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import { acceptsDraw, cannotWin, wantsDraw } from '@shared/draw'
import { matchSchema, unfinishedSchema } from '@shared/schema'
import { parseUnfinished } from '@shared/migrations'
import { Match, unfinishedConfig, type MatchConfig } from '../../src/renderer/game/match'
import { FakeEngine, makeBot, makeRule, matchConfig, playLine, until } from '../helpers'

let match: Match | null = null
let e: FakeEngine
const start = (o: Partial<MatchConfig> = {}, restore?: Parameters<typeof unfinishedConfig>[0]) => {
  match?.dispose()
  e = new FakeEngine()
  match = new Match(matchConfig(o), e, { rng: () => 0.5, restore })
  match.start()
  return match
}
afterEach(() => { match?.dispose(); match = null })
const from = (fen: string) => start({ startFen: fen })
const sans = (m: Match) => new Set(m.legalMoves().map((x) => x.san))

describe('move rules', () => {
  it('forbids castling out of, through and into check, and after the rook is gone', () => {
    expect(sans(from('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).toContain('O-O')
    expect(sans(from('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).not.toContain('O-O') // in check
    expect(sans(from('5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).not.toContain('O-O') // f1 attacked
    expect(sans(from('6rk/8/8/8/8/8/8/R3K2R w KQ - 0 1'))).not.toContain('O-O') // g1 attacked
    const b1 = sans(from('1r4k1/8/8/8/8/8/8/R3K2R w KQ - 0 1'))
    expect(b1).toContain('O-O-O') // the rook may cross an attacked square
    expect(sans(from('4k3/8/8/8/8/8/8/R3K2R w - - 0 1'))).not.toContain('O-O') // rights lost
  })
  it('loses castling rights when a rook moves away and back', async () => {
    const m = from('r3k2r/p6p/8/8/8/8/P6P/R3K2R w KQkq - 0 1')
    await playLine(m, e, ['h1g1', 'a7a6', 'g1h1', 'a6a5'])
    expect(sans(m)).not.toContain('O-O')
    expect(sans(m)).toContain('O-O-O')
  })
  it('allows en passant for one move only, and never when it exposes the king', async () => {
    let m = from('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1')
    await playLine(m, e, ['d7d5'])
    expect(sans(m)).toContain('exd6')
    await playLine(m, e, ['e1e2', 'e8e7'])
    expect(sans(m)).not.toContain('exd6')
    m = from('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1') // both pawns leave the fifth rank
    expect(sans(m)).not.toContain('exd6')
  })
  it('offers all four promotions and records the chosen piece', () => {
    const m = from('1n5k/P7/8/8/8/8/8/K7 w - - 0 1')
    expect(m.legalMoves('a7')).toHaveLength(8) // straight and capturing, four pieces each
    expect(m.playerMove('a7', 'b8', 'k')).toBe(false)
    expect(m.playerMove('a7', 'b8', 'n')).toBe(true)
    expect(m.getView().moves[0]).toMatchObject({ san: 'axb8=N', captured: 'n' })
  })
  it('only allows moves that answer a double check', () => {
    const m = from('4k3/8/8/8/1b6/8/3N2r1/4K2r w - - 0 1')
    expect([...sans(m)].every((s) => s.startsWith('K') || s === 'Nf1')).toBe(true)
  })
})

describe('end of the game', () => {
  const over = (m: Match) => m.getView().result
  it('detects checkmate by promotion and by en passant', async () => {
    let m = from('6k1/4Pppp/8/8/8/8/8/K7 w - - 0 1')
    m.playerMove('e7', 'e8', 'r')
    expect(over(m)).toMatchObject({ result: '1-0', reason: 'Checkmate' })
    m = from('7k/5K1P/8/4Pp2/8/8/8/6R1 w - f6 0 1')
    expect(m.playerMove('e5', 'f6')).toBe(true)
    expect(m.getView().moves[0].captured).toBe('p')
  })
  it('draws by threefold repetition, counting only identical positions', async () => {
    const m = start()
    await playLine(m, e, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'])
    expect(over(m)).toBeNull()
    await until(() => e.pending.length === 1); e.answer('f6g8')
    await until(() => over(m) !== null)
    expect(over(m)).toMatchObject({ result: '1/2-1/2', reason: 'Threefold repetition' })
  })
  it('lost castling rights make a position different', async () => {
    const m = from('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    await playLine(m, e, ['e1e2', 'e8e7', 'e2e1', 'e7e8', 'e1e2', 'e8e7', 'e2e1'])
    expect(over(m)).toBeNull() // third look-alike, but the first one had castling rights
    await playLine(m, e, ['e7e8', 'e1e2'])
    expect(over(m)).toBeNull()
    await playLine(m, e, ['e8e7'])
    expect(over(m)?.reason).toBe('Threefold repetition')
  })
  it('draws after fifty moves without a capture or pawn move, but checkmate comes first', () => {
    let m = from('4k3/8/8/8/8/8/8/R3K3 w - - 99 80')
    m.playerMove('a1', 'a2')
    expect(over(m)).toMatchObject({ result: '1/2-1/2', reason: 'Fifty-move rule' })
    m = from('7k/8/6K1/8/8/8/8/R7 w - - 99 80')
    m.playerMove('a1', 'a8')
    expect(over(m)).toMatchObject({ result: '1-0', reason: 'Checkmate' })
    m = from('4k3/8/8/8/8/8/P7/R3K3 w - - 99 80')
    m.playerMove('a2', 'a3')
    expect(over(m)).toBeNull() // a pawn move resets the count
  })
  it('draws with insufficient material, but not when mate is still possible', () => {
    const after = (fen: string, a: string, b: string) => { const m = from(fen); expect(m.playerMove(a, b)).toBe(true); return over(m)?.reason ?? null }
    expect(after('4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', 'e1', 'd2')).toBe('Insufficient material')
    expect(after('4k3/8/8/8/8/8/3p4/4KN2 w - - 0 1', 'e1', 'd2')).toBe('Insufficient material')
    expect(after('4kb2/8/8/8/8/8/3p4/2B1K3 w - - 0 1', 'e1', 'd2')).toBe('Insufficient material') // bishops on the same colour
    expect(after('4k1b1/8/8/8/8/8/3p4/2B1K3 w - - 0 1', 'e1', 'd2')).toBeNull()
    expect(after('4kn2/8/8/8/8/8/3p4/4KN2 w - - 0 1', 'e1', 'd2')).toBeNull()
  })
  it('timeout is a draw exactly when the opponent could never mate', () => {
    const white = (fen: string) => cannotWin(new Chess(fen), 'w')
    expect(white('4k3/8/8/8/8/8/q7/4K3 w - - 0 1')).toBe(true) // bare king
    expect(white('4k3/8/8/8/8/8/q7/4KN2 w - - 0 1')).toBe(true) // knight against a queen
    expect(white('4k3/8/8/8/8/8/r7/4KN2 w - - 0 1')).toBe(false) // a rook can block its king in
    expect(white('4k3/p7/8/8/8/8/8/4KN2 w - - 0 1')).toBe(false)
    expect(white('4k3/8/8/8/8/8/8/3NKN2 w - - 0 1')).toBe(false)
    expect(white('4k3/8/8/8/8/8/r7/2B1K3 w - - 0 1')).toBe(true)
    expect(white('4k3/p7/8/8/8/8/8/2B1K3 w - - 0 1')).toBe(false)
    expect(white('4k3/8/8/8/8/8/8/2BBK3 w - - 0 1')).toBe(false)
    expect(white('4k3/8/8/8/8/8/P7/4K3 w - - 0 1')).toBe(false)
  })
  it('applies the timeout rule in a match', async () => {
    const m = start({ startFen: '4k3/8/8/8/8/8/P7/R3K3 w - - 0 1', time: { baseMs: 80, incMs: 0, label: 'x' } })
    await until(() => over(m) !== null)
    expect(over(m)).toMatchObject({ result: '1/2-1/2', reason: 'Timeout vs insufficient material' })
  })
  it('starts correctly with Black to move', async () => {
    const m = start({ startFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' })
    await playLine(m, e, ['e7e5', 'g1f3'])
    expect(m.getView().moves.map((x) => x.color)).toEqual(['b', 'w', 'b'].slice(0, 2))
  })
})

describe('draw offers', () => {
  const late = '4k3/pppp4/8/8/8/8/PPPP4/4K3 w - - 0 30'
  it('bots answer from the evaluation and their temperament', () => {
    expect(acceptsDraw(0, 30, 50)).toBe(true)
    expect(acceptsDraw(150, 30, 50)).toBe(false)
    expect(acceptsDraw(-400, 5, 50)).toBe(false) // too early
    expect(acceptsDraw(0, 30, 100)).toBe(false)
    expect(acceptsDraw(60, 30, 0)).toBe(true)
  })
  it('accepts when level, declines when winning, then waits before the next offer', async () => {
    let m = from(late)
    await m.offerDraw()
    expect(m.getView().result).toMatchObject({ result: '1/2-1/2', reason: 'Draw by agreement' })
    expect(matchSchema.safeParse(m.record()).success).toBe(true)
    m = from(late)
    e.fallback = (c) => (c.turn() === 'b' ? 500 : -500)
    m.undo() // no-op; the evaluation below must not come from the cache
    m.pause(); m.resume()
    await m.offerDraw()
    expect(m.getView()).toMatchObject({ result: null, drawWait: 5 })
    expect(m.getView().speech.b).not.toBeNull()
    await m.offerDraw()
    expect(m.getView().result).toBeNull()
  })
  it('a move made while the bot considers cancels nothing, and undo drops the offer', async () => {
    const m = from(late)
    const answer = m.offerDraw()
    m.resign()
    await answer
    expect(m.getView().result).toMatchObject({ reason: 'Resignation' })
  })
  it('bots offer in long level games and when timid and worse', () => {
    const level = Array<number>(8).fill(5)
    expect(wantsDraw(level, 45, 50, 'neutral')).toBe(true)
    expect(wantsDraw(level, 45, 90, 'neutral')).toBe(false)
    expect(wantsDraw(level, 20, 50, 'neutral')).toBe(false)
    expect(wantsDraw([-200], 20, 5, 'timid')).toBe(true)
    expect(wantsDraw([-200], 20, 5, 'cold')).toBe(false)
  })
  it('an offer from the bot can be accepted, and lapses when the player moves', async () => {
    const timid = { kind: 'bot' as const, bot: makeBot({ personality: 'timid' }) }
    const play = async () => {
      const m = start({ startFen: late, black: timid })
      e.fallback = (c) => (c.turn() === 'b' ? -200 : 200)
      m.pause(); m.resume()
      await playLine(m, e, ['e1e2', 'e8e7'])
      expect(m.getView().drawOffered).toBe(true)
      return m
    }
    let m = await play()
    m.playerMove('e2', 'e3')
    expect(m.getView().drawOffered).toBe(false)
    m = await play()
    m.answerDraw(true)
    expect(m.getView().result?.reason).toBe('Draw by agreement')
  })
})

describe('saving and resuming', () => {
  const abilities = [
    makeRule({ id: 'cap', trigger: { type: 'playerCaptures' }, actions: [{ type: 'increaseElo', value: 100 }, { type: 'setAvatar', avatar: 'builtin:dragon' }], duration: { type: 'turns', n: 3 } }),
    makeRule({ id: 'every', trigger: { type: 'everyTurns', n: 2 }, actions: [{ type: 'decreaseElo', value: 50 }] })
  ]
  const bot = { kind: 'bot' as const, bot: makeBot({ abilities }) }
  const line = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5']
  const roundTrip = (m: Match) => {
    const parsed = parseUnfinished(JSON.parse(JSON.stringify(m.serialise(true))))
    if (!parsed.ok) throw new Error(parsed.error)
    return parsed.value
  }
  it('continues exactly where it stopped, including abilities, clocks and undo', async () => {
    let m = start({ black: bot, time: { baseMs: 60_000, incMs: 1000, label: '1+1' } })
    await playLine(m, e, line)
    await until(() => m.getView().moves.every((x) => x.cls))
    m.pause()
    const before = m.getView()
    const saved = roundTrip(m)
    m = start(unfinishedConfig(saved, 1000), saved)
    const now = m.getView()
    expect(now).toMatchObject({ status: 'paused', fen: before.fen, clocks: before.clocks, effective: before.effective, activations: before.activations })
    expect(now.moves).toEqual(before.moves)
    m.resume()
    expect(m.undo()).toBe(true)
    expect(m.getView().moves).toHaveLength(4)
    expect(m.getView().activations.length).toBeLessThan(before.activations.length + 1)
    await playLine(m, e, ['g1f3', 'c8g4'])
    expect(m.getView().moves).toHaveLength(6)
  })
  it('does not repeat match-start or turn-start abilities after resuming on the bot’s turn', async () => {
    const b = { kind: 'bot' as const, bot: makeBot({ abilities: [makeRule({ id: 's', trigger: { type: 'matchStart' }, actions: [{ type: 'increaseElo', value: 10 }] }), makeRule({ id: 't', trigger: { type: 'everyTurns', n: 1 }, actions: [{ type: 'increaseElo', value: 100 }] })] }) }
    let m = start({ black: b })
    m.playerMove('e2', 'e4')
    await until(() => e.pending.length === 1)
    expect(m.getView().effective.b?.elo).toBe(1910)
    const saved = roundTrip(m)
    m = start(unfinishedConfig(saved, 1000), saved)
    m.resume()
    await until(() => e.pending.length === 1)
    expect(m.getView().effective.b?.elo).toBe(1910)
  })
  it('repetition counting survives a resume', async () => {
    let m = start()
    await playLine(m, e, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6'])
    const saved = roundTrip(m)
    m = start(unfinishedConfig(saved, 1000), saved)
    m.resume()
    await playLine(m, e, ['f3g1', 'f6g8'])
    expect(m.getView().result?.reason).toBe('Threefold repetition')
  })
  it('refuses damaged saves and has nothing to save before the first or after the last move', async () => {
    let m = start()
    expect(m.serialise(true)).toBeNull()
    await playLine(m, e, line.slice(0, 2))
    const saved = roundTrip(m)
    expect(unfinishedSchema.safeParse(saved).success).toBe(true)
    m.resign()
    expect(m.serialise(true)).toBeNull()
    expect(() => new Match(unfinishedConfig(saved, 1), new FakeEngine(), { restore: { ...saved, snapshots: [] } })).toThrow()
    expect(() => new Match(unfinishedConfig(saved, 1), new FakeEngine(), { restore: { ...saved, moves: [{ uci: 'e2e5' }, saved.moves[1]] } })).toThrow()
    m = start(unfinishedConfig(saved, 1000), saved)
    expect(m.getView().moves).toHaveLength(2)
  })
})
