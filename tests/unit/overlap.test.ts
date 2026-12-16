// Stress test: many overlapping abilities, random events, thousands of steps.
import { describe, expect, it } from 'vitest'
import { effective, initialAbilityState, MAX_STACKS, packState, processEvents, unpackState, type AbilityState, type GameEvent, type RuleContext, type Skipped } from '@shared/rules'
import { ACTION_TYPES, CONDITION_METRICS, ELO_MAX, ELO_MIN, packedAbilitiesSchema, PERSONALITIES, TRIGGER_TYPES, type AbilityRule, type Bot } from '@shared/schema'
import { makeBot, makeRule, seeded } from '../helpers'

const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)]
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))

const trigger = (r: () => number) => ({ type: pick(r, TRIGGER_TYPES), n: int(r, 1, 300), by: pick(r, ['player', 'bot', 'any']), piece: pick(r, ['p', 'n', 'b', 'r', 'q']) })
function randomBot(r: () => number, rules: number): Bot {
  const ids = Array.from({ length: rules }, (_, i) => `r${i}`)
  const abilities: AbilityRule[] = ids.map((id) => makeRule({
    id, trigger: trigger(r), conditionMode: pick(r, ['AND', 'OR']),
    conditions: r() < 0.3 ? [{ metric: pick(r, CONDITION_METRICS), op: pick(r, ['<', '<=', '=', '>=', '>']), value: int(r, -300, 300) }] : [],
    actions: Array.from({ length: int(r, 1, 4) }, () => ({ type: pick(r, ACTION_TYPES), value: int(r, 0, 3000), text: 'x', ruleId: pick(r, ids), personality: pick(r, PERSONALITIES), avatar: 'builtin:fox' })),
    duration: pick(r, [{ type: 'nextMove' }, { type: 'turns', n: int(r, 1, 6) }, { type: 'seconds', n: int(r, 1, 60) }, { type: 'untilEvent', trigger: trigger(r) }, { type: 'permanent' }]),
    cooldown: pick(r, [0, 0, 3]), maxActivations: pick(r, [0, 0, 5]), stacking: pick(r, ['stack', 'refresh', 'ignore']), priority: int(r, 0, 100)
  }))
  const minElo = int(r, ELO_MIN, 1500); const maxElo = int(r, minElo, ELO_MAX)
  return makeBot({ abilities, minElo, maxElo, startingElo: int(r, minElo, maxElo) })
}
function randomEvents(r: () => number): GameEvent[] {
  const by = () => pick(r, ['player', 'bot'] as const)
  const make: (() => GameEvent)[] = [
    () => ({ type: 'matchStart' }), () => ({ type: 'check', by: by() }), () => ({ type: 'capture', by: by(), piece: pick(r, ['p', 'n', 'b', 'r', 'q']) }), () => ({ type: 'promotion', by: by() }),
    () => ({ type: 'castling', by: by() }), () => ({ type: 'botMoved' }), () => ({ type: 'turnStart' }), () => ({ type: 'hint' }),
    () => ({ type: 'playerQuality', cls: pick(r, ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'] as const) }), () => ({ type: 'evalChange', delta: int(r, -900, 900) })
  ]
  return Array.from({ length: int(r, 0, 4) }, () => pick(r, make)())
}
const randomContext = (r: () => number, nowMs: number): RuleContext => ({
  evalCp: int(r, -1000, 1000), moveNumber: int(r, 1, 80), botTime: r() < 0.5 ? null : int(r, 0, 300), playerTime: r() < 0.5 ? null : int(r, 0, 300),
  materialBalance: int(r, -20, 20), hintsUsed: int(r, 0, 5), playerStreak: int(r, 0, 10), nowMs
})

describe('overlapping abilities', () => {
  it('keeps every invariant over 60,000 random steps', () => {
    for (let seed = 0; seed < 150; seed++) {
      const r = seeded(seed)
      const bot = randomBot(r, int(r, 1, 40))
      let state: AbilityState = initialAbilityState()
      for (let step = 0, now = 0; step < 400; step++, now += 2000) {
        const before = JSON.stringify(state)
        const prev = state
        const skipped: Skipped[] = []
        const { state: next, log } = processEvents(bot, state, randomEvents(r), randomContext(r, now), skipped)
        if (JSON.stringify(prev) !== before) throw new Error(`seed ${seed}: the previous state was changed`)
        state = next
        const e = effective(bot, state)
        // Plain comparisons: 60,000 expect() calls would dominate the run time.
        const ok = e.elo >= bot.minElo && e.elo <= bot.maxElo && e.blunderProbability >= 0 && e.blunderProbability <= 100 &&
          e.aggressiveness >= 0 && e.aggressiveness <= 100 && e.thinkTimeMs >= 50 && e.thinkTimeMs <= 60_000
        if (!ok) throw new Error(`seed ${seed} step ${step}: ${JSON.stringify(e)}`)
        const fired = log.filter((l) => l.kind === 'activated').map((l) => l.ruleId)
        if (new Set(fired).size !== fired.length) throw new Error(`seed ${seed}: a rule fired twice in one batch`)
        for (const rule of bot.abilities) {
          if (rule.maxActivations && (state.counts[rule.id] ?? 0) > rule.maxActivations) throw new Error(`seed ${seed}: activation limit exceeded`)
          if (rule.stacking !== 'stack') {
            const perCopy = rule.actions.filter((a) => a.type !== 'say' && a.type !== 'reset' && a.type !== 'activateAbility').length
            if (state.effects.filter((x) => x.ruleId === rule.id).length > perCopy) throw new Error(`seed ${seed}: ${rule.stacking} stacked`)
          }
        }
      }
      // A save in the middle of all this must restore the same state.
      const packed = packedAbilitiesSchema.parse(JSON.parse(JSON.stringify(packState(bot, state))))
      expect(unpackState(bot, packed)).toEqual(state)
    }
  }, 60_000)

  it('every effect with a limit ends, in any order, and leaves the base values', () => {
    for (let seed = 0; seed < 50; seed++) {
      const r = seeded(1000 + seed)
      const base = randomBot(r, 20)
      const bot = { ...base, abilities: base.abilities.map((a) => ({ ...a, trigger: { type: 'botCaptures' as const }, conditions: [], duration: pick(r, [{ type: 'nextMove' as const }, { type: 'turns' as const, n: int(r, 1, 9) }]) })) }
      let state = initialAbilityState()
      for (let i = 0; i < 10; i++) state = processEvents(bot, state, [{ type: 'botMoved' }, { type: 'capture', by: 'bot', piece: 'p' }], randomContext(r, i)).state
      for (let i = 0; i < 9; i++) state = processEvents(bot, state, [{ type: 'botMoved' }], randomContext(r, 100 + i)).state
      expect(state.effects).toEqual([])
      expect(effective(bot, state)).toEqual(effective(bot, initialAbilityState()))
    }
  })

  it('limits copies of one stacking ability, so endless matches stay fast', () => {
    const bot = makeBot({ abilities: Array.from({ length: 40 }, (_, i) => makeRule({ id: `r${i}`, trigger: { type: 'everyTurns', n: 1 }, actions: Array.from({ length: 10 }, () => ({ type: 'increaseElo', value: 1 })) })) })
    let state = initialAbilityState()
    const ctx = randomContext(seeded(1), 0)
    for (let i = 0; i < MAX_STACKS + 30; i++) state = processEvents(bot, state, [{ type: 'turnStart' }], ctx).state
    expect(state.effects).toHaveLength(MAX_STACKS * 40 * 10)
    const t = performance.now()
    for (let i = 0; i < 20; i++) state = processEvents(bot, state, [{ type: 'botMoved' }], ctx).state
    expect((performance.now() - t) / 20).toBeLessThan(50)
  })

  it('explains why rules did not fire', () => {
    const bot = makeBot({ abilities: [
      makeRule({ id: 'off', enabled: false, trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 1 }] }),
      makeRule({ id: 'once', maxActivations: 1, trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 1 }] }),
      makeRule({ id: 'cool', cooldown: 5, trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 1 }] }),
      makeRule({ id: 'solo', stacking: 'ignore', trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 1 }] }),
      makeRule({ id: 'cond', conditions: [{ metric: 'moveNumber', op: '>', value: 500 }], trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 1 }] })
    ] })
    const ctx = { ...randomContext(seeded(2), 0), moveNumber: 3 }
    const first = processEvents(bot, initialAbilityState(), [{ type: 'check', by: 'player' }], ctx)
    const skipped: Skipped[] = []
    processEvents(bot, first.state, [{ type: 'check', by: 'player' }], ctx, skipped)
    expect(Object.fromEntries(skipped.map((s) => [s.ruleId, s.reason]))).toEqual({ off: 'disabled', once: 'limit', cool: 'cooldown', solo: 'active', cond: 'condition' })
  })
})
