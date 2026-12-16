import { describe, expect, it } from 'vitest'
import { DEFAULT_BOTS } from '@shared/defaults'
import { effective, initialAbilityState, processEvents, type AbilityState, type GameEvent, type RuleContext } from '@shared/rules'
import { BOT_SCHEMA_VERSION, botSchema, ruleSchema, type AbilityRule, type Bot } from '@shared/schema'

const ctx = (o: Partial<RuleContext> = {}): RuleContext => ({
  evalCp: 0, moveNumber: 1, botTime: null, playerTime: null, materialBalance: 0, hintsUsed: 0, playerStreak: 0, nowMs: 0, ...o
})
const rule = (r: Record<string, unknown>): AbilityRule => ruleSchema.parse(r)
const makeBot = (abilities: AbilityRule[], extra: Partial<Bot> = {}): Bot => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, id: 't', name: 'T', startingElo: 1500, abilities, ...extra })

class Sim {
  state: AbilityState = initialAbilityState()
  constructor(readonly bot: Bot) {}
  fire(events: GameEvent[], c: Partial<RuleContext> = {}) {
    const r = processEvents(this.bot, this.state, events, ctx(c))
    this.state = r.state
    return r.log
  }
  get eff() { return effective(this.bot, this.state) }
}
const capture: GameEvent = { type: 'capture', by: 'bot', piece: 'p' }
const check: GameEvent = { type: 'check', by: 'player' }
const moved: GameEvent = { type: 'botMoved' }
const queenLost: GameEvent = { type: 'capture', by: 'player', piece: 'q' }

describe('rule engine', () => {
  it('applies and stacks permanent Elo changes', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] })]))
    s.fire([capture]); s.fire([capture])
    expect(s.eff.elo).toBe(1700)
  })

  it('a duplicated event in one batch activates a rule once', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] })]))
    expect(s.fire([capture, capture])).toHaveLength(1)
    expect(s.eff.elo).toBe(1600)
  })

  it('clamps to the configured Elo range', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 5000 }] })], { maxElo: 1800 }))
    s.fire([capture])
    expect(s.eff.elo).toBe(1800)
  })

  it('turn durations cover exactly N subsequent bot moves', () => {
    const s = new Sim(makeBot([rule({ id: 'q', trigger: { type: 'botLosesQueen' }, actions: [{ type: 'increaseElo', value: 800 }], duration: { type: 'turns', n: 5 } })]))
    s.fire([queenLost])
    for (let i = 0; i < 4; i++) { s.fire([moved]); expect(s.eff.elo).toBe(2300) }
    const log = s.fire([moved])
    expect(s.eff.elo).toBe(1500)
    expect(log).toMatchObject([{ kind: 'expired', eloBefore: 2300, eloAfter: 1500 }])
  })

  it('an effect created by the bot’s own move is not consumed by that move', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }], duration: { type: 'nextMove' } })]))
    s.fire([moved, capture])
    expect(s.eff.elo).toBe(1600)
    s.fire([moved])
    expect(s.eff.elo).toBe(1500)
  })

  it('overlapping effects expire independently', () => {
    const s = new Sim(makeBot([
      rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }], duration: { type: 'turns', n: 3 } }),
      rule({ id: 'b', trigger: { type: 'playerChecks' }, actions: [{ type: 'decreaseElo', value: 300 }], duration: { type: 'turns', n: 1 } })
    ]))
    s.fire([capture]); s.fire([moved]); s.fire([check]); s.fire([capture])
    expect(s.eff.elo).toBe(1500 + 100 - 300 + 100)
    s.fire([moved]) // b ends, first a has 1 left
    expect(s.eff.elo).toBe(1700)
    s.fire([moved])
    expect(s.eff.elo).toBe(1600)
    s.fire([moved])
    expect(s.eff.elo).toBe(1500)
  })

  it('refresh restarts instead of stacking; ignore does neither', () => {
    const mk = (stacking: string) => new Sim(makeBot([rule({ id: 'a', stacking, trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }], duration: { type: 'turns', n: 2 } })]))
    const r = mk('refresh')
    r.fire([capture]); r.fire([moved]); r.fire([capture]); r.fire([moved])
    expect(r.eff.elo).toBe(1600)
    const i = mk('ignore')
    i.fire([capture]); i.fire([moved]); i.fire([capture]); i.fire([moved])
    expect(i.eff.elo).toBe(1500)
  })

  it('seconds expire on game time', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'unrestricted' }], duration: { type: 'seconds', n: 10 } })]))
    s.fire([capture], { nowMs: 5000 })
    s.fire([], { nowMs: 14_999 }); expect(s.eff.unrestricted).toBe(true)
    s.fire([], { nowMs: 15_000 }); expect(s.eff.unrestricted).toBe(false)
  })

  it('until-event lasts until the event, for moments and for states', () => {
    const s = new Sim(makeBot([
      rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }], duration: { type: 'untilEvent', trigger: { type: 'playerChecks' } } }),
      rule({ id: 'b', stacking: 'ignore', trigger: { type: 'botLosing', n: 200 }, actions: [{ type: 'setAggressiveness', value: 100 }], duration: { type: 'untilEvent', trigger: { type: 'botWinning', n: 50 } } })
    ]))
    s.fire([capture]); s.fire([moved]); expect(s.eff.elo).toBe(1600)
    s.fire([check]); expect(s.eff.elo).toBe(1500)
    s.fire([], { evalCp: -300 }); expect(s.eff.aggressiveness).toBe(100)
    s.fire([], { evalCp: 60 }); expect(s.eff.aggressiveness).toBe(50)
  })

  it('state triggers fire on entering the state, not continuously', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botLowTime', n: 30 }, actions: [{ type: 'increaseElo', value: 100 }] })]))
    for (const t of [60, 30, 29, 28]) s.fire([], { botTime: t })
    expect(s.eff.elo).toBe(1600)
    s.fire([], { botTime: 31 }); s.fire([], { botTime: 30 })
    expect(s.eff.elo).toBe(1700)
  })

  it('respects cooldowns and activation limits', () => {
    const s = new Sim(makeBot([rule({ id: 'a', cooldown: 2, maxActivations: 2, trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] })]))
    s.fire([capture]); s.fire([capture]); expect(s.eff.elo).toBe(1600)
    s.fire([moved]); s.fire([capture]); expect(s.eff.elo).toBe(1600)
    s.fire([moved]); s.fire([capture]); expect(s.eff.elo).toBe(1700)
    s.fire([moved]); s.fire([moved]); s.fire([capture]); expect(s.eff.elo).toBe(1700)
  })

  it('evaluates AND / OR conditions', () => {
    const conditions = [{ metric: 'moveNumber', op: '>=', value: 10 }, { metric: 'evaluation', op: '<', value: 0 }]
    const mk = (conditionMode: string) => new Sim(makeBot([rule({ id: 'a', conditionMode, conditions, trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] })]))
    const and = mk('AND'); and.fire([capture], { moveNumber: 12, evalCp: 10 }); expect(and.eff.elo).toBe(1500)
    and.fire([capture], { moveNumber: 12, evalCp: -10 }); expect(and.eff.elo).toBe(1600)
    const or = mk('OR'); or.fire([capture], { moveNumber: 12, evalCp: 10 }); expect(or.eff.elo).toBe(1600)
  })

  it('rules that activate each other terminate, each firing once', () => {
    const s = new Sim(makeBot([
      rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 10 }, { type: 'activateAbility', ruleId: 'b' }] }),
      rule({ id: 'b', trigger: { type: 'playerHint' }, actions: [{ type: 'increaseElo', value: 20 }, { type: 'activateAbility', ruleId: 'a' }, { type: 'activateAbility', ruleId: 'b' }] })
    ]))
    expect(s.fire([capture]).map((l) => l.ruleId)).toEqual(['a', 'b'])
    expect(s.eff.elo).toBe(1530)
  })

  it('priority decides which Elo rule has the last word', () => {
    const s = new Sim(makeBot([
      rule({ id: 'set', priority: 90, trigger: { type: 'botCaptures' }, actions: [{ type: 'setElo', value: 2000 }] }),
      rule({ id: 'add', priority: 10, trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 500 }] })
    ]))
    s.fire([capture])
    expect(s.eff.elo).toBe(2000)
  })

  it('reset clears active effects', () => {
    const s = new Sim(makeBot([
      rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] }),
      rule({ id: 'r', trigger: { type: 'playerChecks' }, actions: [{ type: 'reset' }] })
    ]))
    s.fire([capture]); s.fire([check])
    expect(s.eff.elo).toBe(1500)
    expect(s.state.effects).toHaveLength(0)
  })

  it('never mutates the previous state (undo depends on it)', () => {
    const s = new Sim(makeBot([rule({ id: 'a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }], duration: { type: 'turns', n: 3 } })]))
    s.fire([capture])
    const before = s.state
    const copy = structuredClone(before)
    s.fire([moved, capture])
    expect(before).toEqual(copy)
  })
})

describe('default bots', () => {
  const sim = (id: string) => new Sim(DEFAULT_BOTS.find((b) => b.id === id)!)
  it('Evil Rozman behaves as specified', () => {
    const s = sim('evil-rozman')
    s.fire([check]); expect(s.eff.elo).toBe(1400)
    s.fire([capture]); expect(s.eff.elo).toBe(1550)
    s.fire([{ type: 'playerQuality', cls: 'blunder' }]); expect(s.eff.elo).toBe(1850)
    s.fire([queenLost]); expect(s.eff.elo).toBe(2650)
    for (let i = 0; i < 5; i++) s.fire([moved])
    expect(s.eff.elo).toBe(1850)
    s.fire([{ type: 'turnStart' }], { moveNumber: 30 }); expect(s.eff.unrestricted).toBe(false)
    s.fire([{ type: 'turnStart' }], { moveNumber: 31 }); expect(s.eff.unrestricted).toBe(true)
  })
  it('The Sleeping Dragon wakes exactly on move 16', () => {
    const s = sim('sleeping-dragon')
    for (let n = 1; n <= 15; n++) s.fire([{ type: 'turnStart' }], { moveNumber: n })
    expect(s.eff).toMatchObject({ unrestricted: false, elo: 600 })
    expect(s.fire([{ type: 'turnStart' }], { moveNumber: 16 })[0].cinematic).toBe('awakening')
    expect(s.eff.unrestricted).toBe(true)
  })
  it('The Coward and The Mirror react to the player', () => {
    const c = sim('coward'); c.fire([check]); c.fire([queenLost]); expect(c.eff.elo).toBe(1200)
    const m = sim('mirror')
    m.fire([{ type: 'playerQuality', cls: 'best' }]); expect(m.eff.elo).toBe(1250)
    m.fire([{ type: 'playerQuality', cls: 'mistake' }]); expect(m.eff.elo).toBe(1100)
  })
})
