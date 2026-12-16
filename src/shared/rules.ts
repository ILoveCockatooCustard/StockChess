// Dynamic ability engine. Pure and immutable: state in, state out. That makes undo,
// replay and testing trivial, and guarantees that rules cannot touch anything else.
//
// Termination: within one batch every rule may activate at most once, including
// through "activate another ability", so rule chains cannot loop.
import { ELO_MAX, type AbilityRule, type Action, type Bot, type Condition, type PackedAbilities, type Trigger } from './schema'

export type GameEvent =
  | { type: 'matchStart' }
  | { type: 'check'; by: 'player' | 'bot' }
  | { type: 'capture'; by: 'player' | 'bot'; piece: string }
  | { type: 'promotion'; by: 'player' | 'bot' }
  | { type: 'castling'; by: 'player' | 'bot' }
  /** The bot finished a move. Advances turn-based durations. */
  | { type: 'botMoved' }
  /** The bot is about to choose a move. */
  | { type: 'turnStart' }
  | { type: 'playerQuality'; cls: 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' }
  | { type: 'evalChange'; delta: number }
  | { type: 'hint' }

/** Everything is from the bot's point of view. */
export interface RuleContext {
  evalCp: number
  moveNumber: number
  botTime: number | null
  playerTime: number | null
  materialBalance: number
  hintsUsed: number
  playerStreak: number
  nowMs: number
}

type Expiry =
  | { kind: 'moves'; left: number }
  | { kind: 'time'; at: number }
  | { kind: 'event'; trigger: Trigger; levelWas: boolean }
  | { kind: 'permanent' }

export interface ActiveEffect {
  uid: number
  ruleId: string
  action: Action
  priority: number
  expiry: Expiry
}

export interface AbilityState {
  effects: ActiveEffect[]
  seq: number
  /** Moves the bot has completed. */
  botMoves: number
  counts: Record<string, number>
  lastFired: Record<string, number>
  /** Last known truth of state-like triggers, so they fire on the transition only. */
  levels: Record<string, boolean>
}

export interface Effective {
  elo: number
  unrestricted: boolean
  blundersEnabled: boolean
  blunderProbability: number
  aggressiveness: number
  thinkTimeMs: number
  personality: Bot['personality']
  avatar: string
}

export interface RuleActivation {
  kind: 'activated' | 'expired'
  ruleId: string
  ruleName: string
  eloBefore: number
  eloAfter: number
  unrestricted: boolean
  /** Already unrestricted before, so a rating change makes no visible difference. */
  wasUnrestricted: boolean
  cinematic: AbilityRule['cinematic']
  sound: AbilityRule['sound']
  effect: AbilityRule['effect']
  colour: string
  says: string[]
}

export const initialAbilityState = (): AbilityState => ({
  effects: [], seq: 0, botMoves: 0, counts: {}, lastFired: {}, levels: {}
})

/** Rating for records and graphs: unrestricted play sits at the top of the rated scale. */
export const shownElo = (e: Effective): number => (e.unrestricted ? ELO_MAX : e.elo)

/**
 * Most simultaneous copies of one stacking rule. Past this the oldest copy ends, which
 * keeps very long matches fast. 50 copies is far beyond the point where Elo is clamped.
 */
export const MAX_STACKS = 50

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Fold the active effects over the bot's base values: low priority first, then oldest first. */
export function effective(bot: Bot, state: AbilityState): Effective {
  const e: Effective = {
    elo: clamp(bot.startingElo, bot.minElo, bot.maxElo),
    unrestricted: bot.unrestricted,
    blundersEnabled: bot.blundersEnabled,
    blunderProbability: bot.blunderProbability,
    aggressiveness: bot.aggressiveness,
    thinkTimeMs: bot.thinkTimeMs,
    personality: bot.personality,
    avatar: bot.avatar
  }
  const ordered = [...state.effects].sort((a, b) => a.priority - b.priority || a.uid - b.uid)
  for (const { action: a } of ordered) {
    const v = a.value ?? 0
    switch (a.type) {
      case 'increaseElo': e.elo = clamp(e.elo + v, bot.minElo, bot.maxElo); break
      case 'decreaseElo': e.elo = clamp(e.elo - v, bot.minElo, bot.maxElo); break
      case 'setElo': e.elo = clamp(v, bot.minElo, bot.maxElo); break
      case 'unrestricted': e.unrestricted = true; break
      case 'increaseBlunder': e.blunderProbability = clamp(e.blunderProbability + v, 0, 100); break
      case 'decreaseBlunder': e.blunderProbability = clamp(e.blunderProbability - v, 0, 100); break
      case 'disableBlunders': e.blundersEnabled = false; break
      case 'setAggressiveness': e.aggressiveness = clamp(v, 0, 100); break
      case 'setThinkTime': e.thinkTimeMs = clamp(v, 50, 60_000); break
      case 'setPersonality': if (a.personality) e.personality = a.personality; break
      case 'setAvatar': if (a.avatar) e.avatar = a.avatar; break
    }
  }
  return e
}

/** Triggers describing an ongoing state; they fire when the state is entered. null = not such a trigger. */
function level(t: Trigger, c: RuleContext): boolean | null {
  switch (t.type) {
    case 'botWinning': return c.evalCp >= (t.n ?? 200)
    case 'botLosing': return c.evalCp <= -(t.n ?? 200)
    case 'botLowTime': return c.botTime !== null && c.botTime <= (t.n ?? 30)
    case 'playerLowTime': return c.playerTime !== null && c.playerTime <= (t.n ?? 30)
    default: return null
  }
}

function matches(t: Trigger, events: GameEvent[], c: RuleContext, botMoves: number): boolean {
  const owns = (by: 'player' | 'bot') => !t.by || t.by === 'any' || t.by === by
  return events.some((e) => {
    switch (t.type) {
      case 'matchStart': return e.type === 'matchStart'
      case 'playerChecks': return e.type === 'check' && e.by === 'player'
      case 'botChecks': return e.type === 'check' && e.by === 'bot'
      case 'playerCaptures': return e.type === 'capture' && e.by === 'player'
      case 'botCaptures': return e.type === 'capture' && e.by === 'bot'
      // "by" names the owner of the captured piece.
      case 'pieceCaptured': return e.type === 'capture' && e.piece === (t.piece ?? 'q') && owns(e.by === 'player' ? 'bot' : 'player')
      case 'playerLosesQueen': return e.type === 'capture' && e.by === 'bot' && e.piece === 'q'
      case 'botLosesQueen': return e.type === 'capture' && e.by === 'player' && e.piece === 'q'
      case 'promotion': return e.type === 'promotion' && owns(e.by)
      case 'castling': return e.type === 'castling' && owns(e.by)
      case 'playerBlunder': return e.type === 'playerQuality' && e.cls === 'blunder'
      case 'playerMistake': return e.type === 'playerQuality' && (e.cls === 'mistake' || e.cls === 'blunder')
      case 'playerExcellent': return e.type === 'playerQuality' && (e.cls === 'best' || e.cls === 'excellent')
      case 'playerStreak':
        return e.type === 'playerQuality' && c.playerStreak > 0 && c.playerStreak % Math.max(1, t.n ?? 3) === 0
      case 'evalSwing': return e.type === 'evalChange' && Math.abs(e.delta) >= (t.n ?? 200)
      case 'playerHint': return e.type === 'hint'
      case 'moveNumber': return e.type === 'turnStart' && c.moveNumber === (t.n ?? 1)
      case 'everyTurns': return e.type === 'turnStart' && (botMoves + 1) % Math.max(1, Math.round(t.n ?? 5)) === 0
      default: return false
    }
  })
}

function test(c: Condition, ctx: RuleContext, elo: number, active: number): boolean {
  const actual = {
    botElo: elo, evaluation: ctx.evalCp, moveNumber: ctx.moveNumber,
    // With no clock, time is unlimited.
    botTime: ctx.botTime ?? Infinity, playerTime: ctx.playerTime ?? Infinity,
    materialBalance: ctx.materialBalance, hintsUsed: ctx.hintsUsed,
    playerStreak: ctx.playerStreak, activeAbilities: active
  }[c.metric]
  switch (c.op) {
    case '<': return actual < c.value
    case '<=': return actual <= c.value
    case '=': return actual === c.value
    case '>=': return actual >= c.value
    case '>': return actual > c.value
  }
}

export interface ProcessResult { state: AbilityState; log: RuleActivation[] }
/** Why a triggered rule did not activate. Only collected by the ability tester. */
export interface Skipped { ruleId: string; ruleName: string; reason: 'disabled' | 'limit' | 'cooldown' | 'active' | 'condition' }

export function processEvents(bot: Bot, prev: AbilityState, events: GameEvent[], ctx: RuleContext, skipped?: Skipped[]): ProcessResult {
  const skip = (r: AbilityRule, reason: Skipped['reason']) => { skipped?.push({ ruleId: r.id, ruleName: r.name, reason }) }
  // Clock ticks arrive ten times a second; most have nothing to do.
  if (!events.length && !prev.effects.some((e) => e.expiry.kind === 'time' || e.expiry.kind === 'event') && !bot.abilities.some((r) => level(r.trigger, ctx) !== null)) return { state: prev, log: [] }
  let state: AbilityState = {
    ...prev,
    effects: prev.effects.map((e) => ({ ...e, expiry: { ...e.expiry } })),
    counts: { ...prev.counts }, lastFired: { ...prev.lastFired }, levels: { ...prev.levels }
  }
  const log: RuleActivation[] = []
  const rules = new Map(bot.abilities.map((r) => [r.id, r]))

  // 1. Expire. Happens before activation so an effect is never consumed by the event that created it.
  const botMoved = events.some((e) => e.type === 'botMoved')
  const matchedBotMoves = state.botMoves
  if (botMoved) state.botMoves++
  const expired: ActiveEffect[] = []
  const kept: ActiveEffect[] = []
  for (const eff of state.effects) {
    const x = eff.expiry
    let done = false
    if (x.kind === 'moves' && botMoved) done = --x.left <= 0
    else if (x.kind === 'time') done = ctx.nowMs >= x.at
    else if (x.kind === 'event') {
      const now = level(x.trigger, ctx)
      done = now === null ? matches(x.trigger, events, ctx, matchedBotMoves) : now && !x.levelWas
      if (now !== null) x.levelWas = now
    }
    ;(done ? expired : kept).push(eff)
  }
  if (expired.length) {
    // Report once per rule even if several of its effects end together.
    for (const ruleId of new Set(expired.map((e) => e.ruleId))) {
      const before = effective(bot, state)
      state = { ...state, effects: state.effects.filter((e) => e.ruleId !== ruleId || !expired.includes(e)) }
      const after = effective(bot, state)
      log.push({
        kind: 'expired', ruleId, ruleName: rules.get(ruleId)?.name ?? 'Ability',
        eloBefore: before.elo, eloAfter: after.elo, unrestricted: after.unrestricted, wasUnrestricted: before.unrestricted, cinematic: 'none', sound: 'none', effect: 'none', colour: '', says: []
      })
    }
    state.effects = kept
  }

  // 2. Find triggered rules. Highest priority activates first.
  const triggered = bot.abilities.filter((r) => {
    if (!r.enabled) { if (skipped && matches(r.trigger, events, ctx, matchedBotMoves)) skip(r, 'disabled'); return false }
    const now = level(r.trigger, ctx)
    if (now === null) return matches(r.trigger, events, ctx, matchedBotMoves)
    const was = state.levels[r.id] ?? false
    state.levels[r.id] = now
    return now && !was
  })
  triggered.sort((a, b) => b.priority - a.priority)

  // 3. Activate, following chains. `visited` bounds the work by the number of rules.
  const visited = new Set<string>()
  const queue = [...triggered]
  while (queue.length) {
    const rule = queue.shift()!
    if (visited.has(rule.id)) continue
    if (!rule.enabled) { skip(rule, 'disabled'); continue }
    visited.add(rule.id)

    const before = effective(bot, state)
    const count = state.counts[rule.id] ?? 0
    const last = state.lastFired[rule.id]
    if (rule.maxActivations > 0 && count >= rule.maxActivations) { skip(rule, 'limit'); continue }
    if (last !== undefined && state.botMoves - last < rule.cooldown) { skip(rule, 'cooldown'); continue }
    const activeRules = new Set(state.effects.map((e) => e.ruleId))
    if (rule.stacking === 'ignore' && activeRules.has(rule.id)) { skip(rule, 'active'); continue }
    if (rule.conditions.length) {
      const check = (c: Condition) => test(c, ctx, before.elo, activeRules.size)
      if (!(rule.conditionMode === 'AND' ? rule.conditions.every(check) : rule.conditions.some(check))) { skip(rule, 'condition'); continue }
    }

    state.counts[rule.id] = count + 1
    state.lastFired[rule.id] = state.botMoves
    if (rule.stacking === 'refresh') state.effects = state.effects.filter((e) => e.ruleId !== rule.id)
    else if (rule.stacking === 'stack') {
      const mine = state.effects.filter((e) => e.ruleId === rule.id)
      const perCopy = rule.actions.filter((a) => a.type !== 'say' && a.type !== 'reset' && a.type !== 'activateAbility').length
      if (perCopy && mine.length >= MAX_STACKS * perCopy) { const oldest = new Set(mine.slice(0, perCopy)); state.effects = state.effects.filter((e) => !oldest.has(e)) }
    }

    const says: string[] = []
    for (const action of rule.actions) {
      if (action.type === 'say') { if (action.text) says.push(action.text) }
      else if (action.type === 'reset') state.effects = []
      else if (action.type === 'activateAbility') {
        const next = action.ruleId ? rules.get(action.ruleId) : undefined
        if (next) queue.push(next)
      } else {
        state.effects = [...state.effects, {
          uid: ++state.seq, ruleId: rule.id, action, priority: rule.priority, expiry: makeExpiry(rule, ctx)
        }]
      }
    }
    const after = effective(bot, state)
    log.push({
      kind: 'activated', ruleId: rule.id, ruleName: rule.name, eloBefore: before.elo, eloAfter: after.elo,
      unrestricted: after.unrestricted, wasUnrestricted: before.unrestricted, cinematic: rule.cinematic, sound: rule.sound, effect: rule.effect, colour: rule.colour, says
    })
  }
  return { state, log }
}

function makeExpiry(rule: AbilityRule, ctx: RuleContext): Expiry {
  const d = rule.duration
  switch (d.type) {
    case 'nextMove': return { kind: 'moves', left: 1 }
    case 'turns': return { kind: 'moves', left: d.n }
    case 'seconds': return { kind: 'time', at: ctx.nowMs + d.n * 1000 }
    case 'untilEvent': return { kind: 'event', trigger: d.trigger, levelWas: level(d.trigger, ctx) ?? false }
    case 'permanent': return { kind: 'permanent' }
  }
}

// ---------- saving ----------
export function packState(bot: Bot, s: AbilityState): PackedAbilities {
  const rules = new Map(bot.abilities.map((r) => [r.id, r]))
  return {
    ...s,
    effects: s.effects.flatMap(({ action, ...e }) => { const i = rules.get(e.ruleId)?.actions.indexOf(action) ?? -1; return i < 0 ? [] : [{ ...e, action: i }] })
  }
}
export function unpackState(bot: Bot, p: PackedAbilities): AbilityState {
  const rules = new Map(bot.abilities.map((r) => [r.id, r]))
  return { ...p, effects: p.effects.flatMap((e) => { const action = rules.get(e.ruleId)?.actions[e.action]; return action ? [{ ...e, action }] : [] }) }
}

/** Human-readable remaining time for the active abilities list. */
export function describeExpiry(e: ActiveEffect, nowMs: number): string {
  switch (e.expiry.kind) {
    case 'moves': return `${e.expiry.left} move${e.expiry.left === 1 ? '' : 's'}`
    case 'time': return `${Math.max(0, Math.ceil((e.expiry.at - nowMs) / 1000))}s`
    case 'event': return 'until event'
    case 'permanent': return 'permanent'
  }
}
