// Match controller: rules, clocks, engine turns, abilities, coach and undo.
// UI-free, so human games, bot battles and tests all run the same code.
//
// Stale-response safety: `gen` changes whenever the current line of play is
// abandoned (undo, resign, restart, pause, dispose). Every await is followed by a
// check that the generation is unchanged before anything is applied.
import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js'
import { toCp, winLoss, classify } from '@shared/analysis'
import { coachBeforeMove, coachFarewell, coachGreeting, coachOnMove, type CoachMessage } from '@shared/coach'
import { botLine, drawLine } from '@shared/dialogue'
import { acceptsDraw, cannotWin, DRAW_MIN_MOVE, wantsDraw } from '@shared/draw'
import type { EngineApi, SearchResult } from '@shared/engine-types'
import { effective, initialAbilityState, packState, processEvents, shownElo, unpackState, type AbilityState, type Effective, type GameEvent, type RuleActivation, type RuleContext } from '@shared/rules'
import { ELO_MAX, NATIVE_ELO_MIN, SAVE_SCHEMA_VERSION, newId, type Activation, type Bot, type Coach, type DialogueEvent, type Eval, type MatchRecord, type MoveClass, type Unfinished } from '@shared/schema'
import { allocateTime, chooseMove } from '@shared/strength'
import { material, other } from '@shared/tactics'

const CLASSIC_STATE = initialAbilityState()

export type SideConfig = { kind: 'human'; name: string; avatar: string } | { kind: 'bot'; bot: Bot }
export interface TimeControl { baseMs: number; incMs: number; label: string }

export interface MatchConfig {
  mode: 'play' | 'battle'
  white: SideConfig
  black: SideConfig
  time: TimeControl | null
  coach?: Coach | null
  abilities: boolean
  undo: 'off' | 'limited' | 'unlimited'
  hints: boolean
  maxThinkMs: number
  /** Bot battles: think-time multiplier and pause between moves. */
  speed?: number
  appVersion: string
  /** Battles are adjudicated as a draw after this many half-moves. */
  maxPlies?: number
  startFen?: string
}

export interface PlayedMove { san: string; uci: string; from: string; to: string; color: Color; captured?: PieceSymbol; cls?: MoveClass; /** Evaluation after the move, White's view. */ cp?: number; fen: string; whiteElo?: number; blackElo?: number }
export interface Notification { id: number; side: Color; name: string; avatar: string; activation: RuleActivation }
export interface MatchResult { result: '1-0' | '0-1' | '1/2-1/2'; winner: Color | null; reason: string }

export interface MatchView {
  fen: string
  turn: Color
  moves: PlayedMove[]
  status: 'playing' | 'paused' | 'over' | 'error'
  error?: string
  thinking: Color | null
  clocks: Record<Color, number> | null
  evaluation: Eval | null
  effective: Record<Color, Effective | null>
  abilities: Record<Color, AbilityState>
  elapsedMs: number
  speech: Record<Color, { id: number; text: string } | null>
  coach: (CoachMessage & { id: number }) | null
  hint: { from: string; to: string } | null
  hintsUsed: number
  undosLeft: number
  canUndo: boolean
  result: MatchResult | null
  activations: Activation[]
  inCheck: boolean
  /** An offer by the bot that the player may accept until they move. */
  drawOffered: boolean
  /** Own moves until the player may offer a draw; null while an offer is being considered. */
  drawWait: number | null
  /** Current bot search, for the debug overlay. */
  thinkingMs: number
}

export type MatchSignal = { type: 'notification'; note: Notification } | { type: 'move'; move: PlayedMove; check: boolean } | { type: 'over'; result: MatchResult } | { type: 'hint' } | { type: 'speech'; side: Color; text: string }

interface PositionInfo { eval: Eval; pv: string[] }
interface Snapshot {
  abilities: Record<Color, AbilityState>
  clocks: Record<Color, number> | null
  streak: Record<Color, number>
  hints: Record<Color, number>
  activations: number
  lastEval: Eval | null
}

const UNDO_LIMIT = 3
/** Half-moves between draw offers, for both sides. */
const DRAW_COOLDOWN = 10
const COLORS: Color[] = ['w', 'b']

export class Match {
  readonly config: MatchConfig
  private chess: Chess
  private readonly startFen: string
  private gen = 0
  private status: MatchView['status'] = 'playing'
  private error?: string
  private moves: PlayedMove[] = []
  private snapshots: Snapshot[] = []
  private abilities: Record<Color, AbilityState> = { w: initialAbilityState(), b: initialAbilityState() }
  private clocks: Record<Color, number> | null
  private clockSince: number | null = null
  private elapsed = 0
  private elapsedSince: number | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private positions = new Map<string, Promise<PositionInfo | null>>()
  private lastEval: Eval | null = null
  private streak: Record<Color, number> = { w: 0, b: 0 }
  private hints: Record<Color, number> = { w: 0, b: 0 }
  private activations: Activation[] = []
  private speech: MatchView['speech'] = { w: null, b: null }
  private coachMsg: MatchView['coach'] = null
  private hint: MatchView['hint'] = null
  private undosUsed = 0
  private thinking: Color | null = null
  private result: MatchResult | null = null
  private seq = 0
  /** Ply whose turn-start rules already ran; prevents repeats after pause or retry. */
  private turnStartPly = -1
  private thinkingSince: number | null = null
  private drawOffered = false
  private drawPending = false
  /** First ply at which the next draw offer is allowed. */
  private drawReadyPly = 0
  private readonly restored: boolean
  /** A match starts once. Starting it again would leave a timer running for ever. */
  private begun = false
  /** Evaluation follow-ups run strictly in order. */
  private pipeline: Promise<void> = Promise.resolve()
  private viewListeners = new Set<() => void>()
  private signalListeners = new Set<(s: MatchSignal) => void>()
  private view: MatchView
  private readonly now: () => number
  private readonly rng: () => number

  constructor(config: MatchConfig, private readonly engine: EngineApi, opts: { now?: () => number; rng?: () => number; restore?: Unfinished } = {}) {
    this.config = config
    this.now = opts.now ?? (() => performance.now())
    this.rng = opts.rng ?? Math.random
    this.chess = new Chess(config.startFen)
    this.startFen = this.chess.fen()
    this.clocks = config.time ? { w: config.time.baseMs, b: config.time.baseMs } : null
    this.restored = !!opts.restore
    if (opts.restore) this.restore(opts.restore)
    this.view = this.buildView()
  }

  // ---------- subscription ----------
  subscribe = (fn: () => void): (() => void) => { this.viewListeners.add(fn); return () => this.viewListeners.delete(fn) }
  onSignal = (fn: (s: MatchSignal) => void): (() => void) => { this.signalListeners.add(fn); return () => this.signalListeners.delete(fn) }
  getView = (): MatchView => this.view
  private emit(): void { this.view = this.buildView(); this.viewListeners.forEach((f) => f()) }
  private signal(s: MatchSignal): void { this.signalListeners.forEach((f) => f(s)) }

  // ---------- helpers ----------
  private side(c: Color): SideConfig { return c === 'w' ? this.config.white : this.config.black }
  private bot(c: Color): Bot | null { const s = this.side(c); return s.kind === 'bot' ? s.bot : null }
  private role(c: Color): 'white' | 'black' { return c === 'w' ? 'white' : 'black' }
  private human(): Color | null { return COLORS.find((c) => this.side(c).kind === 'human') ?? null }
  /** A classic bot always plays at its own settings, whatever the ability state holds. */
  private eff(c: Color): Effective | null { const b = this.bot(c); return b ? effective(b, b.classic ? CLASSIC_STATE : this.abilities[c]) : null }
  private ratingOf(c: Color): number | undefined { const e = this.eff(c); return e ? shownElo(e) : undefined }
  private elapsedMs(): number { return this.elapsed + (this.elapsedSince === null ? 0 : this.now() - this.elapsedSince) }
  private remaining(c: Color): number | null {
    if (!this.clocks) return null
    const running = this.clockSince !== null && this.chess.turn() === c ? this.now() - this.clockSince : 0
    return Math.max(0, this.clocks[c] - running)
  }

  private buildView(): MatchView {
    const human = this.human()
    const undosLeft = this.config.undo === 'unlimited' ? Infinity : this.config.undo === 'limited' ? UNDO_LIMIT - this.undosUsed : 0
    return {
      fen: this.chess.fen(), turn: this.chess.turn(), moves: [...this.moves], status: this.status, error: this.error,
      thinking: this.thinking, clocks: this.clocks ? { w: this.remaining('w')!, b: this.remaining('b')! } : null,
      evaluation: this.lastEval, effective: { w: this.eff('w'), b: this.eff('b') }, abilities: this.abilities,
      elapsedMs: this.elapsedMs(), speech: this.speech, coach: this.coachMsg, hint: this.hint,
      hintsUsed: human ? this.hints[human] : 0, undosLeft,
      canUndo: !!human && undosLeft > 0 && this.status === 'playing' && this.moves.some((m) => m.color === human),
      result: this.result, activations: this.activations, inCheck: this.chess.inCheck(), drawOffered: this.drawOffered,
      drawWait: this.drawPending ? null : Math.max(0, DRAW_MIN_MOVE - this.chess.moveNumber(), Math.ceil((this.drawReadyPly - this.moves.length) / 2)),
      thinkingMs: this.thinking && this.thinkingSince !== null ? this.now() - this.thinkingSince : 0
    }
  }

  // ---------- lifecycle ----------
  start(): void {
    if (this.begun) return
    this.begun = true
    this.timer = setInterval(this.tick, 100)
    // A restored match waits, paused, until the player resumes it.
    if (this.restored) { this.emit(); return }
    this.elapsedSince = this.now()
    for (const c of COLORS) { this.fire(c, [{ type: 'matchStart' }]); this.speak(c, 'greeting') }
    if (this.config.coach) this.say(coachGreeting(this.config.coach, this.rng))
    this.emit()
    void this.evaluate()
    this.nextTurn()
  }

  dispose(): void {
    this.begun = true
    this.gen++
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.viewListeners.clear()
    this.signalListeners.clear()
    this.stopEngines()
  }

  private stopEngines(): void {
    this.engine.stop('white'); this.engine.stop('black'); this.engine.stop('analysis')
  }

  /** Abandon all outstanding asynchronous work. */
  private invalidate(): number {
    this.gen++
    this.thinking = null
    this.hint = null
    this.drawPending = false
    this.positions.clear()
    this.pipeline = Promise.resolve()
    this.stopEngines()
    return this.gen
  }

  private tick = (): void => {
    if (this.status !== 'playing') return
    if (this.clocks && this.clockSince !== null) {
      const c = this.chess.turn()
      if (this.remaining(c)! <= 0) {
        const drawn = cannotWin(this.chess, other(c))
        return this.finish(drawn ? null : other(c), drawn ? 'Timeout vs insufficient material' : 'Time out')
      }
    }
    for (const c of COLORS) if (this.bot(c)) this.fire(c, [])
    this.emit()
  }

  private stopClock(): void {
    if (this.clocks && this.clockSince !== null) this.clocks[this.chess.turn()] = this.remaining(this.chess.turn())!
    this.clockSince = null
  }

  // ---------- play ----------
  legalMoves(from?: string): Move[] {
    if (this.status !== 'playing' || this.side(this.chess.turn()).kind !== 'human') return []
    const all = this.chess.moves({ verbose: true })
    return from ? all.filter((m) => m.from === from) : all
  }

  /** Returns false (and changes nothing) for anything that is not a legal human move. */
  playerMove(from: string, to: string, promotion?: string): boolean {
    const legal = this.legalMoves(from).find((m) => m.to === to && (m.promotion ?? '') === (promotion ?? ''))
    if (!legal) return false
    this.apply(legal.lan)
    return true
  }

  private apply(uci: string): void {
    const mover = this.chess.turn()
    this.stopClock()
    this.snapshots.push({
      abilities: { ...this.abilities }, clocks: this.clocks ? { ...this.clocks } : null, streak: { ...this.streak },
      hints: { ...this.hints }, activations: this.activations.length, lastEval: this.lastEval
    })
    const before = this.position()
    // chess.js throws on illegal input, so even a faulty engine cannot corrupt the game.
    const m = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    if (this.clocks && this.config.time) this.clocks[mover] += this.config.time.incMs
    this.hint = null
    this.thinking = null
    this.drawOffered = false

    for (const c of COLORS) {
      if (!this.bot(c)) continue
      const by = c === mover ? 'bot' : 'player'
      const ev: GameEvent[] = []
      if (c === mover) ev.push({ type: 'botMoved' })
      if (m.captured) ev.push({ type: 'capture', by, piece: m.captured })
      if (m.isPromotion()) ev.push({ type: 'promotion', by })
      if (m.isKingsideCastle() || m.isQueensideCastle()) ev.push({ type: 'castling', by })
      if (this.chess.inCheck()) ev.push({ type: 'check', by })
      const spoke = this.fire(c, ev)
      if (!spoke) this.speakAbout(c, mover, m)
    }

    const played: PlayedMove = {
      san: m.san, uci: m.lan, from: m.from, to: m.to, color: mover, captured: m.captured, fen: m.after,
      whiteElo: this.ratingOf('w'), blackElo: this.ratingOf('b')
    }
    this.moves.push(played)
    this.signal({ type: 'move', move: played, check: this.chess.inCheck() })

    const ply = this.moves.length
    this.queueReview(ply, m, before, this.position())
    if (this.checkEnd()) return
    this.maybeOfferDraw(mover)
    this.emit()
    this.nextTurn()
  }

  private checkEnd(): boolean {
    const c = this.chess
    if (c.isCheckmate()) this.finish(other(c.turn()), 'Checkmate')
    else if (c.isStalemate()) this.finish(null, 'Stalemate')
    else if (c.isInsufficientMaterial()) this.finish(null, 'Insufficient material')
    else if (c.isThreefoldRepetition()) this.finish(null, 'Threefold repetition')
    else if (c.isDrawByFiftyMoves()) this.finish(null, 'Fifty-move rule')
    else if (this.config.maxPlies && this.moves.length >= this.config.maxPlies) this.finish(null, 'Move limit (adjudicated)')
    else return false
    return true
  }

  private nextTurn(): void {
    if (this.status !== 'playing') return
    const c = this.chess.turn()
    if (this.bot(c)) void this.botTurn(c)
    else {
      if (this.clocks) this.clockSince = this.now()
      void this.advise()
    }
  }

  private async botTurn(c: Color): Promise<void> {
    const gen = this.gen
    const bot = this.bot(c)!
    this.thinking = c
    this.thinkingSince = this.now()
    this.emit()
    // Let quality-based abilities settle first. Clocks are stopped meanwhile.
    await this.pipeline
    if (gen !== this.gen || this.status !== 'playing') return
    if (this.turnStartPly !== this.moves.length) {
      this.turnStartPly = this.moves.length
      this.fire(c, [{ type: 'turnStart' }])
    }
    if (this.clocks) this.clockSince = this.now()
    this.emit()
    const speed = this.config.speed ?? 1
    const eff = this.eff(c)!
    const started = this.thinkingSince = this.now()
    const movetime = allocateTime(eff.thinkTimeMs / speed, this.config.maxThinkMs, this.remaining(c), this.config.time?.incMs ?? 0)
    try {
      const chosen = await chooseMove({
        engine: this.engine, role: this.role(c), bot, eff, startFen: this.startFen,
        moves: this.moves.map((m) => m.uci), history: this.moves.map((m) => m.san), chess: new Chess(this.chess.fen()),
        movetime, rng: this.rng
      })
      // Simulated ratings use a fixed search depth, so there thinking time sets the pace only.
      const paced = !eff.unrestricted && eff.elo < NATIVE_ELO_MIN && chosen?.source !== 'book' ? movetime : 0
      const minDelay = Math.max((this.config.mode === 'play' ? 450 : 350) / speed, paced)
      const wait = minDelay - (this.now() - started)
      if (wait > 15 && (this.remaining(c) ?? Infinity) > 5000) await new Promise((r) => setTimeout(r, wait))
      if (gen !== this.gen || this.status !== 'playing') return
      if (!chosen) throw new Error('The engine returned no move.')
      this.apply(chosen.uci)
    } catch (e) {
      if (gen !== this.gen) return
      this.fail(e)
    }
  }

  private fail(e: unknown): void {
    this.stopClock()
    this.status = 'error'
    this.error = e instanceof Error ? e.message : String(e)
    this.thinking = null
    this.emit()
  }

  retry(): void {
    if (this.status !== 'error') return
    this.invalidate()
    this.status = 'playing'
    this.error = undefined
    this.requeueReviews()
    this.emit()
    this.nextTurn()
  }

  // ---------- evaluation ----------
  /** Evaluation of the current position, White's point of view, shared by all consumers. */
  private position(chess: Chess = this.chess): Promise<PositionInfo | null> {
    const fen = chess.fen()
    const cached = this.positions.get(fen)
    if (cached) return cached
    let p: Promise<PositionInfo | null>
    if (chess.isCheckmate()) p = Promise.resolve({ eval: { mate: chess.turn() === 'w' ? -0.5 : 0.5 }, pv: [] })
    else if (chess.isGameOver()) p = Promise.resolve({ eval: { cp: 0 }, pv: [] })
    else {
      const white = chess.turn() === 'w'
      const movetime = this.config.mode === 'battle' ? Math.max(30, 120 / (this.config.speed ?? 1)) : 300
      p = this.engine.search('analysis', { fen, movetime }).then(
        (r) => (r ? toPosition(r, white) : null),
        () => null // Evaluation is optional; the game continues without it.
      )
    }
    this.positions.set(fen, p)
    return p
  }

  private async evaluate(): Promise<void> {
    const gen = this.gen
    const p = await this.position()
    if (gen !== this.gen || !p) return
    this.lastEval = p.eval
    this.emit()
  }

  private queueReview(ply: number, m: Move, before: Promise<PositionInfo | null>, after: Promise<PositionInfo | null>): void {
    const gen = this.gen
    this.pipeline = this.pipeline.then(() => this.review(gen, ply, m.color, m, before, after))
  }

  /** A pause or engine failure may have cut off the review of the latest moves. */
  private requeueReviews(): void {
    const history = this.chess.history({ verbose: true })
    let from = this.moves.length
    while (from > 0 && !this.moves[from - 1].cls && this.moves.length - from < 4) from--
    for (let i = from; i < history.length; i++)
      this.queueReview(i + 1, history[i], this.position(new Chess(history[i].before)), this.position(new Chess(history[i].after)))
  }

  private async review(gen: number, ply: number, mover: Color, m: Move, beforeP: Promise<PositionInfo | null>, afterP: Promise<PositionInfo | null>): Promise<void> {
    const [before, after] = await Promise.all([beforeP, afterP])
    if (gen !== this.gen || !before || !after) return
    const loss = before.pv[0] === m.lan ? 0 : winLoss(before.eval, after.eval, mover)
    const cls = classify(loss, before.pv[0] === m.lan)
    if (this.moves[ply - 1]) this.moves[ply - 1] = { ...this.moves[ply - 1], cls, cp: toCp(after.eval) }
    const delta = toCp(after.eval) - toCp(before.eval)
    this.lastEval = after.eval
    this.streak[mover] = cls === 'best' || cls === 'excellent' || cls === 'good' ? this.streak[mover] + 1 : 0

    if (this.status === 'playing') {
      for (const c of COLORS) {
        if (!this.bot(c)) continue
        const ev: GameEvent[] = [{ type: 'evalChange', delta }]
        if (c !== mover) ev.push({ type: 'playerQuality', cls })
        const prevCp = toCp(before.eval) * (c === 'w' ? 1 : -1)
        const nowCp = toCp(after.eval) * (c === 'w' ? 1 : -1)
        if (this.fire(c, ev)) continue
        if (c !== mover && cls === 'blunder') this.speak(c, 'playerBlunder')
        else if (c !== mover && cls === 'best' && Math.abs(nowCp) < 600) this.speak(c, 'playerExcellent')
        else if (prevCp < 300 && nowCp >= 300) this.speak(c, 'winning')
        else if (prevCp > -300 && nowCp <= -300) this.speak(c, 'losing')
      }
    }
    if (this.config.coach && mover === this.human() && this.status === 'playing') {
      const msg = coachOnMove(this.config.coach, {
        fenBefore: m.before, move: m, cls, loss, bestPv: before.pv, replyPv: after.pv,
        mateAgainst: after.eval.mate !== undefined && (after.eval.mate > 0) !== (mover === 'w')
      }, this.rng)
      if (msg) this.say(msg)
    }
    this.emit()
  }

  private async advise(): Promise<void> {
    const gen = this.gen
    const fen = this.chess.fen()
    const p = await this.position()
    if (gen !== this.gen || this.chess.fen() !== fen || this.status !== 'playing' || !this.config.coach || this.moves.length < 2) return
    const msg = coachBeforeMove(this.config.coach, fen, p?.pv ?? [], this.rng)
    if (msg) { this.say(msg); this.emit() }
  }

  // ---------- abilities ----------
  private context(c: Color): RuleContext {
    const sign = c === 'w' ? 1 : -1
    const rem = (x: Color) => { const r = this.remaining(x); return r === null ? null : r / 1000 }
    return {
      evalCp: this.lastEval ? toCp(this.lastEval) * sign : 0,
      moveNumber: this.chess.moveNumber(), botTime: rem(c), playerTime: rem(other(c)),
      materialBalance: material(this.chess, c) - material(this.chess, other(c)),
      hintsUsed: this.hints[other(c)], playerStreak: this.streak[other(c)], nowMs: this.elapsedMs()
    }
  }

  /** Feed events to one bot's rules. Returns true if a rule made the bot speak. */
  private fire(c: Color, events: GameEvent[]): boolean {
    const bot = this.bot(c)
    if (!bot || bot.classic || !this.config.abilities || !bot.abilities.length) {
      if (bot && events.some((e) => e.type === 'botMoved')) this.abilities = { ...this.abilities, [c]: { ...this.abilities[c], botMoves: this.abilities[c].botMoves + 1 } }
      return false
    }
    const { state, log } = processEvents(bot, this.abilities[c], events, this.context(c))
    this.abilities = { ...this.abilities, [c]: state }
    let spoke = false
    for (const a of log) {
      this.activations = [...this.activations, {
        // Move and turn-start events belong to the move being made, which is not in the list yet.
        side: c, ruleId: a.ruleId, ruleName: a.ruleName, ply: this.moves.length + (events.some((e) => e.type === 'botMoved' || e.type === 'capture' || e.type === 'check' || e.type === 'promotion' || e.type === 'castling' || e.type === 'turnStart') ? 1 : 0),
        eloBefore: a.eloBefore, eloAfter: a.eloAfter, unrestricted: a.unrestricted, kind: a.kind
      }]
      this.signal({ type: 'notification', note: { id: ++this.seq, side: c, name: bot.name, avatar: effective(bot, state).avatar, activation: a } })
      if (a.says.length) { this.utter(c, a.says.join(' ')); spoke = true }
    }
    return spoke
  }

  // ---------- dialogue ----------
  private utter(c: Color, text: string): void {
    this.speech = { ...this.speech, [c]: { id: ++this.seq, text } }
    this.signal({ type: 'speech', side: c, text })
  }
  private speak(c: Color, event: DialogueEvent): void {
    const bot = this.bot(c)
    const eff = this.eff(c)
    if (!bot || !eff) return
    const text = botLine(bot, eff.personality, event, this.rng)
    if (text) this.utter(c, text)
  }
  private speakAbout(c: Color, mover: Color, m: Move): void {
    if (this.chess.isGameOver()) return
    if (c === mover) {
      if (this.chess.inCheck()) this.speak(c, 'givesCheck')
      else if (m.captured) this.speak(c, 'capture')
    } else if (m.captured === 'q') this.speak(c, 'losesQueen')
    else if (this.chess.inCheck()) this.speak(c, 'checked')
    else if (m.captured && m.captured !== 'p') this.speak(c, 'losesPiece')
  }
  private say(m: CoachMessage): void { this.coachMsg = { ...m, id: ++this.seq } }

  // ---------- player actions ----------
  async requestHint(): Promise<void> {
    const human = this.human()
    if (!this.config.hints || this.status !== 'playing' || !human || this.chess.turn() !== human) return
    const gen = this.gen
    const fen = this.chess.fen()
    const p = await this.position()
    if (gen !== this.gen || this.chess.fen() !== fen || this.status !== 'playing' || !p?.pv[0] || this.hint) return
    this.hint = { from: p.pv[0].slice(0, 2), to: p.pv[0].slice(2, 4) }
    this.hints[human]++
    this.signal({ type: 'hint' })
    this.fire(other(human), [{ type: 'hint' }])
    this.emit()
  }

  /** Take back to the player's previous decision. */
  undo(): boolean {
    const human = this.human()
    if (!human || !this.view.canUndo || this.status !== 'playing') return false
    this.stopClock()
    this.invalidate()
    let snap: Snapshot | undefined
    do { this.chess.undo(); this.moves.pop(); snap = this.snapshots.pop() } while (this.moves.length && this.chess.turn() !== human)
    if (snap) {
      this.abilities = snap.abilities
      if (snap.clocks) this.clocks = snap.clocks
      this.streak = snap.streak
      this.activations = this.activations.slice(0, snap.activations)
      this.lastEval = snap.lastEval
    }
    this.undosUsed++
    this.turnStartPly = -1
    this.drawOffered = false
    this.coachMsg = null
    void this.evaluate()
    this.emit()
    this.nextTurn()
    return true
  }

  // ---------- draws ----------
  /** The bot decides from a real evaluation of the position. */
  async offerDraw(): Promise<void> {
    const human = this.human()
    if (!human || this.status !== 'playing' || this.view.drawWait !== 0) return
    const bot = other(human)
    const gen = this.gen
    this.drawPending = true
    this.emit()
    const p = await this.position()
    if (gen !== this.gen || this.status !== 'playing') return
    this.drawPending = false
    const eff = this.eff(bot)!
    const accepted = p !== null && acceptsDraw(toCp(p.eval) * (bot === 'w' ? 1 : -1), this.chess.moveNumber(), eff.aggressiveness)
    if (accepted) { this.finish(null, 'Draw by agreement'); this.utter(bot, drawLine(eff.personality, 'accept')); this.emit(); return }
    this.drawReadyPly = this.moves.length + DRAW_COOLDOWN
    this.utter(bot, drawLine(eff.personality, 'decline'))
    this.emit()
  }

  answerDraw(accept: boolean): void {
    if (!this.drawOffered || this.status !== 'playing') return
    this.drawOffered = false
    if (accept) this.finish(null, 'Draw by agreement')
    else this.emit()
  }

  /** A bot may offer together with its own move, in games against a person. */
  private maybeOfferDraw(mover: Color): void {
    const eff = this.eff(mover)
    if (!eff || eff.unrestricted || !this.human() || this.moves.length < this.drawReadyPly) return
    // The newest move has not been evaluated yet.
    const recent = this.moves.slice(-9, -1).map((m) => (m.cp === undefined ? undefined : m.cp * (mover === 'w' ? 1 : -1)))
    if (!wantsDraw(recent, this.chess.moveNumber(), eff.aggressiveness, eff.personality)) return
    this.drawOffered = true
    this.drawReadyPly = this.moves.length + DRAW_COOLDOWN * 3
    this.utter(mover, drawLine(eff.personality, 'offer'))
  }

  resign(): void {
    const human = this.human()
    if (human && (this.status === 'playing' || this.status === 'paused' || this.status === 'error')) this.finish(other(human), 'Resignation')
  }

  pause(): void {
    if (this.status !== 'playing') return
    this.stopClock()
    this.elapsed = this.elapsedMs()
    this.elapsedSince = null
    this.status = 'paused'
    this.invalidate()
    this.emit()
  }

  resume(): void {
    if (this.status !== 'paused') return
    this.status = 'playing'
    this.elapsedSince = this.now()
    this.requeueReviews()
    this.emit()
    void this.evaluate()
    this.nextTurn()
  }

  setSpeed(speed: number): void { this.config.speed = speed }

  private finish(winner: Color | null, reason: string): void {
    if (this.status === 'over') return
    this.stopClock()
    this.elapsed = this.elapsedMs()
    this.elapsedSince = null
    this.status = 'over'
    this.thinking = null
    this.hint = null
    this.drawOffered = false
    this.engine.stop('white'); this.engine.stop('black')
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.result = { result: winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2', winner, reason }
    for (const c of COLORS) this.speak(c, winner === null ? 'draw' : winner === c ? 'win' : 'loss')
    if (this.config.coach) {
      const human = this.human()
      const msg = coachFarewell(this.config.coach, winner === null ? null : winner === human, this.rng)
      if (msg) this.say(msg)
    }
    this.emit()
    this.signal({ type: 'over', result: this.result })
  }

  // ---------- saving an unfinished match ----------
  /** Everything needed to continue later, or null when there is nothing to continue. */
  serialise(evalBar: boolean): Unfinished | null {
    const human = this.human()
    const c = human && other(human)
    const bot = c && this.bot(c)
    const player = human && this.side(human)
    if (!human || !c || !bot || player?.kind !== 'human' || !this.moves.length || this.status === 'over') return null
    return {
      schemaVersion: SAVE_SCHEMA_VERSION, createdWith: this.config.appVersion, savedAt: new Date().toISOString(), evalBar, human,
      player: { name: player.name, avatar: player.avatar }, bot, coach: this.config.coach ?? null, time: this.config.time,
      abilitiesOn: this.config.abilities, undo: this.config.undo, hintsOn: this.config.hints, ...(this.config.startFen ? { startFen: this.config.startFen } : {}),
      moves: this.moves.map((m) => ({ uci: m.uci, cls: m.cls, cp: m.cp, whiteElo: m.whiteElo, blackElo: m.blackElo })),
      snapshots: this.snapshots.map((s) => ({ ...s, abilities: packState(bot, s.abilities[c]) })),
      abilities: packState(bot, this.abilities[c]), clocks: this.clocks ? { w: this.remaining('w')!, b: this.remaining('b')! } : null,
      elapsedMs: this.elapsedMs(), streak: this.streak, hints: this.hints, activations: this.activations, undosUsed: this.undosUsed,
      turnStartPly: this.turnStartPly, lastEval: this.lastEval, drawReadyPly: this.drawReadyPly
    }
  }

  private restore(u: Unfinished): void {
    if (u.snapshots.length !== u.moves.length) throw new Error('The saved match is incomplete.')
    const c = other(u.human)
    const bot = this.bot(c)!
    const both = (p: Unfinished['abilities']): Record<Color, AbilityState> => ({ w: initialAbilityState(), b: initialAbilityState(), [c]: unpackState(bot, p) })
    for (const s of u.moves) {
      const m = this.chess.move({ from: s.uci.slice(0, 2), to: s.uci.slice(2, 4), promotion: s.uci[4] })
      this.moves.push({ san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, captured: m.captured, fen: m.after, cls: s.cls, cp: s.cp, whiteElo: s.whiteElo, blackElo: s.blackElo })
    }
    if (this.chess.isGameOver()) throw new Error('The saved match is already over.')
    this.snapshots = u.snapshots.map((s) => ({ ...s, abilities: both(s.abilities) }))
    this.abilities = both(u.abilities)
    this.clocks = u.clocks
    this.elapsed = u.elapsedMs
    this.streak = u.streak
    this.hints = u.hints
    this.activations = u.activations
    this.undosUsed = u.undosUsed
    this.turnStartPly = u.turnStartPly
    this.lastEval = u.lastEval
    this.drawReadyPly = u.drawReadyPly
    this.status = 'paused'
  }

  record(): MatchRecord {
    const info = (c: Color): MatchRecord['white'] => {
      const s = this.side(c)
      if (s.kind === 'human') return { name: s.name, avatar: s.avatar, kind: 'human' }
      return { name: s.bot.name, avatar: s.bot.avatar, kind: 'bot', startElo: s.bot.unrestricted ? ELO_MAX : s.bot.startingElo, endElo: this.ratingOf(c) }
    }
    return {
      schemaVersion: SAVE_SCHEMA_VERSION, createdWith: this.config.appVersion, id: newId('match'), date: new Date().toISOString(),
      mode: this.config.mode, white: info('w'), black: info('b'), result: this.result?.result ?? '*', reason: this.result?.reason ?? 'Unfinished',
      timeControl: this.config.time?.label ?? '-', ...(this.config.startFen ? { startFen: this.config.startFen } : {}),
      moves: this.moves.map((m) => ({ san: m.san, uci: m.uci, whiteElo: m.whiteElo, blackElo: m.blackElo })),
      activations: this.activations, keep: false
    }
  }
}

/** Settings of a saved match. Pass the save itself as `restore` when creating the Match. */
export function unfinishedConfig(u: Unfinished, maxThinkMs: number): MatchConfig {
  const player: SideConfig = { kind: 'human', ...u.player }
  const bot: SideConfig = { kind: 'bot', bot: u.bot }
  return {
    mode: 'play', white: u.human === 'w' ? player : bot, black: u.human === 'w' ? bot : player, time: u.time, coach: u.coach, abilities: u.abilitiesOn,
    undo: u.undo, hints: u.hintsOn, maxThinkMs, appVersion: u.createdWith, ...(u.startFen ? { startFen: u.startFen } : {})
  }
}

function toPosition(r: SearchResult, white: boolean): PositionInfo | null {
  const l = r.lines[0]
  if (!l) return null
  const sign = white ? 1 : -1
  return { eval: l.mate !== undefined ? { mate: l.mate * sign } : { cp: (l.cp ?? 0) * sign + 0 }, pv: l.pv } // + 0 turns -0 into 0
}
