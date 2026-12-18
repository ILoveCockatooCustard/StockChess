// Every setting in the bot creator must change something real. Each test sets one value
// and checks the commands sent to the engine, the chosen move, or what the player sees.
// `covered` at the end fails when a new setting is added without a test here.
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import { botLine } from '@shared/dialogue'
import type { EngineApi, SearchRequest } from '@shared/engine-types'
import { OPENINGS } from '@shared/openings'
import { effective, initialAbilityState, processEvents, type RuleContext } from '@shared/rules'
import { ACTION_TYPES, botSchema, DIALOGUE_EVENTS, TRIGGER_TYPES, type Action, type Bot, type TriggerType } from '@shared/schema'
import { chooseMove, ERROR_BANDS, type MoveSource } from '@shared/strength'
import { Match } from '../../src/renderer/game/match'
import { FakeEngine, makeBot, makeRule, matchConfig, seeded, until } from '../helpers'

/** Italian-style middlegame with checks, captures, sacrifices and quiet moves. */
const FEN = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQK2R w KQ - 0 8'
const SCORES: Record<string, number> = { e1g1: 40, g5f7: 20, c4f7: 10, a2a3: 35, h2h4: 5, c1e3: 30, g5h7: 0, f2f3: -30, d1h5: -150, c3d5: 25, c4b5: 28, b2b4: -110, c4a6: -380, d1g4: -900 }
const LEGAL = new Map(new Chess(FEN).moves({ verbose: true }).map((m) => [m.lan, m]))

async function sample(over: Partial<Bot>, n = 600, best = 'a2a3') {
  const bot = makeBot({ startingElo: 1000, aggressiveness: 50, ...over })
  const reqs: SearchRequest[] = []
  const engine: EngineApi = { stop: () => {}, search: async (_r, q) => {
    reqs.push(q)
    const lines = Object.entries(SCORES).sort((a, b) => b[1] - a[1]).map(([uci, cp], i) => ({ multipv: i + 1, depth: 5, cp, pv: [uci] }))
    return { best, depth: 5, lines: q.multipv && q.multipv > 1 ? lines : lines.slice(0, 1) }
  } }
  const rng = seeded(11)
  const moves: { uci: string; source: MoveSource; loss: number }[] = []
  for (let i = 0; i < n; i++) {
    const m = await chooseMove({ engine, role: 'white', bot, eff: effective(bot, initialAbilityState()), startFen: FEN, moves: [], history: [], chess: new Chess(FEN), movetime: 100, rng })
    moves.push({ uci: m!.uci, source: m!.source, loss: 40 - SCORES[m!.uci] })
  }
  const share = (f: (m: (typeof moves)[number]) => boolean) => moves.filter(f).length / n
  return { reqs, moves, share, loss: moves.reduce((s, m) => s + m.loss, 0) / n }
}
const forcing = (uci: string) => /[+x]/.test(LEGAL.get(uci)!.san)

let match: Match | null = null
afterEach(() => { match?.dispose(); match = null })
const inMatch = (over: Partial<Bot>, o: Parameters<typeof matchConfig>[0] = {}) => {
  const e = new FakeEngine()
  match = new Match(matchConfig({ black: { kind: 'bot', bot: makeBot(over) }, speed: 1, ...o }), e, { rng: () => 0 })
  match.start()
  return { e, m: match }
}

const covered = new Set<string>()
const setting = (name: keyof Bot | (keyof Bot)[], fn: () => Promise<void> | void) => { [name].flat().forEach((n) => covered.add(n)); it([name].flat().join(', '), fn) }

describe('strength', () => {
  setting('startingElo', async () => {
    const losses = []
    for (const startingElo of [100, 500, 900, 1300]) losses.push((await sample({ startingElo })).loss)
    expect(losses).toEqual([...losses].sort((a, b) => b - a))
    expect(losses[0]).toBeGreaterThan(losses[3] * 2)
    for (const startingElo of [1320, 2000, 3190]) expect((await sample({ startingElo }, 1)).reqs[0].limitElo).toBe(startingElo)
  })
  setting(['minElo', 'maxElo'], () => {
    const bot = makeBot({ startingElo: 1500, minElo: 1400, maxElo: 1600, abilities: [makeRule({ id: 'u', trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 900 }] }), makeRule({ id: 'd', trigger: { type: 'playerHint' }, actions: [{ type: 'decreaseElo', value: 900 }] })] })
    const ctx: RuleContext = { evalCp: 0, moveNumber: 1, botTime: null, playerTime: null, materialBalance: 0, hintsUsed: 0, playerStreak: 0, nowMs: 0 }
    expect(effective(bot, processEvents(bot, initialAbilityState(), [{ type: 'check', by: 'player' }], ctx).state).elo).toBe(1600)
    expect(effective(bot, processEvents(bot, initialAbilityState(), [{ type: 'hint' }], ctx).state).elo).toBe(1400)
  })
  setting('unrestricted', async () => {
    const s = await sample({ unrestricted: true, startingElo: 100, blunderProbability: 100 }, 20)
    expect(s.reqs.every((q) => q.limitElo === undefined && !q.multipv)).toBe(true)
    expect(s.share((m) => m.source === 'unrestricted')).toBe(1)
  })
  setting('thinkTimeMs', async () => {
    // Rated by Stockfish: the search itself gets longer.
    let { e, m } = inMatch({ thinkTimeMs: 200 }, { maxThinkMs: 5000 })
    m.playerMove('e2', 'e4'); await until(() => e.pending.length === 1)
    expect(e.pending[0].req.movetime).toBe(200)
    ;({ e, m } = inMatch({ thinkTimeMs: 3000 }, { maxThinkMs: 5000 }))
    m.playerMove('e2', 'e4'); await until(() => e.pending.length === 1)
    expect(e.pending[0].req.movetime).toBe(3000)
    // Simulated: fixed search depth, so the bot waits instead.
    const reply = async (thinkTimeMs: number) => {
      const x = inMatch({ thinkTimeMs, startingElo: 800 })
      x.m.playerMove('e2', 'e4'); await until(() => x.e.pending.length === 1)
      expect(x.e.pending[0].req.depth).toBeGreaterThan(0)
      const t = performance.now()
      x.e.answer('e7e5'); await until(() => x.m.getView().moves.length === 2)
      return performance.now() - t
    }
    expect(await reply(1200)).toBeGreaterThan((await reply(50)) + 500)
  })
})

describe('style', () => {
  for (const startingElo of [1000, 1800]) {
    setting('aggressiveness', async () => {
      const best = 'a2a3'
      const passive = await sample({ startingElo, aggressiveness: 0, riskTolerance: 100 }, 600, best)
      const wild = await sample({ startingElo, aggressiveness: 100, riskTolerance: 100 }, 600, best)
      expect(wild.share((m) => forcing(m.uci)), `at ${startingElo}`).toBeGreaterThan(passive.share((m) => forcing(m.uci)) + 0.1)
    })
    setting('sacrifice', async () => {
      const none = await sample({ startingElo, sacrifice: 0, riskTolerance: 100 })
      const lots = await sample({ startingElo, sacrifice: 100, riskTolerance: 100 })
      // Nxh7 gives a knight for a pawn. Nxf7 and Bxf7 are covered, so they are not sacrifices.
      const offers = (m: { uci: string }) => m.uci === 'g5h7'
      expect(lots.share(offers), `at ${startingElo}`).toBeGreaterThan(none.share(offers) + 0.05)
    })
    setting('riskTolerance', async () => {
      const o = { startingElo, aggressiveness: 100, sacrifice: 100 }
      const careful = await sample({ ...o, riskTolerance: 0 }); const reckless = await sample({ ...o, riskTolerance: 100 })
      expect(reckless.share((m) => forcing(m.uci)), `at ${startingElo}`).toBeGreaterThan(careful.share((m) => forcing(m.uci)) + 0.05)
    })
  }
  it('style never trades the limiter’s move for a better one', async () => {
    // c4b5 is the limiter’s pick (28). Moves scored higher by the deeper search must never replace it.
    for (const aggressiveness of [0, 100]) {
      const s = await sample({ startingElo: 1800, aggressiveness, sacrifice: 100, riskTolerance: 100 }, 300, 'c4b5')
      expect(s.moves.every((m) => SCORES[m.uci] <= SCORES.c4b5), `aggressiveness ${aggressiveness}`).toBe(true)
    }
  })
  setting('openings', async () => {
    for (const o of OPENINGS) {
      const bot = makeBot({ openings: [o.id] })
      const ply = o.side === 'w' ? 0 : 1
      const chess = new Chess(); const history = o.moves.slice(0, ply); history.forEach((m) => chess.move(m))
      const engine: EngineApi = { stop: () => {}, search: async () => { throw new Error('book moves need no search') } }
      const m = await chooseMove({ engine, role: 'white', bot, eff: effective(bot, initialAbilityState()), startFen: new Chess().fen(), moves: chess.history({ verbose: true }).map((x) => x.lan), history, chess, movetime: 10, rng: () => 0 })
      expect(m?.source, o.id).toBe('book')
      expect(chess.move({ from: m!.uci.slice(0, 2), to: m!.uci.slice(2, 4) }).san).toBe(o.moves[ply])
    }
  })
})

describe('mistakes', () => {
  for (const startingElo of [1000, 1800]) for (const [name, kind, worst] of [['blunderProbability', 'blunder', 2000], ['mistakeProbability', 'mistake', 2000], ['inaccuracyProbability', 'inaccuracy', 2000]] as const) {
    setting(name, async () => {
      const s = await sample({ startingElo, [name]: 40, maxSeverity: worst })
      expect(s.share((m) => m.source === kind), `at ${startingElo}`).toBeGreaterThan(0.33)
      expect(s.share((m) => m.source === kind)).toBeLessThan(0.47)
      const [lo, hi] = ERROR_BANDS[kind]
      expect(s.moves.filter((m) => m.source === kind).every((m) => m.loss >= lo && m.loss < hi)).toBe(true)
      expect((await sample({ startingElo, [name]: 0 })).share((m) => m.source === kind)).toBe(0)
    })
  }
  setting('blundersEnabled', async () => {
    const s = await sample({ startingElo: 100, blunderProbability: 100, blundersEnabled: false })
    expect(s.moves.every((m) => m.loss < ERROR_BANDS.blunder[0])).toBe(true)
  })
  setting('maxSeverity', async () => {
    const s = await sample({ startingElo: 100, blunderProbability: 100, maxSeverity: 120 })
    expect(Math.max(...s.moves.map((m) => m.loss))).toBeLessThanOrEqual(120)
    expect(Math.max(...(await sample({ startingElo: 100, blunderProbability: 100, maxSeverity: 2000 })).moves.map((m) => m.loss))).toBeGreaterThan(250)
  })
})

describe('character', () => {
  setting('personality', () => {
    const line = (p: Bot['personality']) => botLine(makeBot(), p, 'win', () => 0)
    expect(line('dramatic')).not.toBe(line('cold'))
  })
  setting('dialogue', () => {
    for (const ev of DIALOGUE_EVENTS) expect(botLine(makeBot({ dialogue: { [ev]: ['Mine!'] } }), 'neutral', ev, () => 0)).toBe('Mine!')
  })
  setting(['name', 'avatar'], () => {
    const { m } = inMatch({ name: 'Zed', avatar: 'builtin:skull' })
    expect(m.record().black).toMatchObject({ name: 'Zed', avatar: 'builtin:skull' })
    expect(m.getView().effective.b?.avatar).toBe('builtin:skull')
  })
})

describe('abilities', () => {
  const base: RuleContext = { evalCp: 0, moveNumber: 1, botTime: 100, playerTime: 100, materialBalance: 0, hintsUsed: 0, playerStreak: 0, nowMs: 0 }
  const EVENTS: Record<TriggerType, [Parameters<typeof processEvents>[2], Partial<RuleContext>]> = {
    matchStart: [[{ type: 'matchStart' }], {}], playerChecks: [[{ type: 'check', by: 'player' }], {}], botChecks: [[{ type: 'check', by: 'bot' }], {}],
    playerCaptures: [[{ type: 'capture', by: 'player', piece: 'p' }], {}], botCaptures: [[{ type: 'capture', by: 'bot', piece: 'p' }], {}], pieceCaptured: [[{ type: 'capture', by: 'bot', piece: 'q' }], {}],
    playerLosesQueen: [[{ type: 'capture', by: 'bot', piece: 'q' }], {}], botLosesQueen: [[{ type: 'capture', by: 'player', piece: 'q' }], {}],
    promotion: [[{ type: 'promotion', by: 'bot' }], {}], castling: [[{ type: 'castling', by: 'player' }], {}],
    playerBlunder: [[{ type: 'playerQuality', cls: 'blunder' }], {}], playerMistake: [[{ type: 'playerQuality', cls: 'mistake' }], {}], playerExcellent: [[{ type: 'playerQuality', cls: 'excellent' }], {}],
    playerStreak: [[{ type: 'playerQuality', cls: 'good' }], { playerStreak: 3 }], moveNumber: [[{ type: 'turnStart' }], { moveNumber: 3 }], everyTurns: [[{ type: 'turnStart' }], {}],
    botWinning: [[], { evalCp: 300 }], botLosing: [[], { evalCp: -300 }], evalSwing: [[{ type: 'evalChange', delta: -300 }], {}],
    playerLowTime: [[], { playerTime: 2 }], botLowTime: [[], { botTime: 2 }], playerHint: [[{ type: 'hint' }], {}]
  }
  const n: Partial<Record<TriggerType, number>> = { everyTurns: 1, botWinning: 200, botLosing: 200, evalSwing: 200 }
  it.each(TRIGGER_TYPES)('trigger %s fires on its event and not otherwise', (type) => {
    const bot = makeBot({ abilities: [makeRule({ id: 'x', trigger: { type, n: n[type] ?? 3 }, actions: [{ type: 'increaseElo', value: 50 }] })] })
    const [events, ctx] = EVENTS[type]
    expect(effective(bot, processEvents(bot, initialAbilityState(), events, { ...base, ...ctx }).state).elo).toBe(1850)
    expect(processEvents(bot, initialAbilityState(), [{ type: 'botMoved' }], base).log).toEqual([])
  })
  const ACTS: Record<Action['type'], [Partial<Action>, (b: Bot, log: ReturnType<typeof processEvents>) => unknown]> = {
    increaseElo: [{ value: 100 }, (b, r) => effective(b, r.state).elo === 1900], decreaseElo: [{ value: 100 }, (b, r) => effective(b, r.state).elo === 1700], setElo: [{ value: 900 }, (b, r) => effective(b, r.state).elo === 900],
    unrestricted: [{}, (b, r) => effective(b, r.state).unrestricted], increaseBlunder: [{ value: 30 }, (b, r) => effective(b, r.state).blunderProbability === 40], decreaseBlunder: [{ value: 5 }, (b, r) => effective(b, r.state).blunderProbability === 5],
    disableBlunders: [{}, (b, r) => !effective(b, r.state).blundersEnabled], setAggressiveness: [{ value: 7 }, (b, r) => effective(b, r.state).aggressiveness === 7], setThinkTime: [{ value: 99 }, (b, r) => effective(b, r.state).thinkTimeMs === 99],
    setPersonality: [{ personality: 'timid' }, (b, r) => effective(b, r.state).personality === 'timid'], setAvatar: [{ avatar: 'builtin:fox' }, (b, r) => effective(b, r.state).avatar === 'builtin:fox'],
    say: [{ text: 'Hello' }, (_, r) => r.log[0].says[0] === 'Hello'], activateAbility: [{ ruleId: 'other' }, (b, r) => effective(b, r.state).elo === 1801], reset: [{}, (_, r) => r.state.effects.length === 0]
  }
  it.each(ACTION_TYPES)('action %s has its effect', (type) => {
    const [extra, check] = ACTS[type]
    const bot = makeBot({ blunderProbability: 10, abilities: [
      makeRule({ id: 'x', trigger: { type: 'playerHint' }, actions: [{ type, ...extra }] }),
      makeRule({ id: 'other', trigger: { type: 'promotion' }, actions: [{ type: 'increaseElo', value: 1 }] })
    ] })
    const start = type === 'reset' ? processEvents(bot, initialAbilityState(), [{ type: 'promotion', by: 'bot' }], base).state : initialAbilityState()
    expect(check(bot, processEvents(bot, start, [{ type: 'hint' }], base))).toBeTruthy()
  })
  setting('abilities', () => { /* covered by the two tables above */ })
  setting('classic', () => { /* tests/unit/classic.test.ts: no ability can change a classic bot's strength, even if forced in */ })
})

it('no setting is left without a test', () => {
  const informational = ['schemaVersion', 'createdWith', 'id', 'description', 'updatedAt']
  // Spoken lines need the browser's speech engine: see tests/e2e.
  const elsewhere = ['voice']
  expect(Object.keys(botSchema.shape).filter((k) => !covered.has(k) && !informational.includes(k) && !elsewhere.includes(k))).toEqual([])
})
