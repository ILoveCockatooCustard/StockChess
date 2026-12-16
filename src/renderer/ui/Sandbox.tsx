// Ability tester. Runs the same rule engine and the same move selection as a real
// match, but the player decides which events happen.
import { useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { describeExpiry, effective, initialAbilityState, processEvents, type AbilityState, type GameEvent, type RuleActivation, type RuleContext, type Skipped } from '@shared/rules'
import type { AbilityEffect, Bot } from '@shared/schema'
import { chooseMove, type ChosenMove } from '@shared/strength'
import { uciToMove } from '@shared/tactics'
import { say } from '../game/voice'
import { api, errorText, useStore } from '../store'
import { Avatar } from './art'
import { Button, Field, Select, Slider, Toggle } from './controls'
import { activationChange, announce, EffectLayer } from './hud'
import { describeAction } from './RuleBuilder'

const PIECES = [['p', 'pawn'], ['n', 'knight'], ['b', 'bishop'], ['r', 'rook'], ['q', 'queen']] as const
const POSITIONS = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Start position'],
  ['r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6', 'Quiet middlegame'],
  ['r1bq1rk1/ppp2ppp/2np1n2/2b1p1N1/2B1P3/2NP4/PPP2PPP/R1BQK2R w KQ - 0 8', 'Attack on the king'],
  ['8/5pk1/6p1/1p5p/1P3P1P/4K1P1/8/8 w - - 0 40', 'Pawn endgame']
] as const
const REASON: Record<Skipped['reason'], string> = {
  disabled: 'it is switched off', limit: 'it reached its activation limit', cooldown: 'it is still cooling down',
  active: 'it is already active', condition: 'its IF conditions were not met'
}
const SOURCE: Record<ChosenMove['source'], string> = {
  book: 'preferred opening', unrestricted: 'full Stockfish', native: 'Stockfish at this Elo', simulated: 'simulated Elo', style: 'style choice',
  inaccuracy: 'deliberate inaccuracy', mistake: 'deliberate mistake', blunder: 'deliberate blunder'
}
const SAMPLES = 10

type Ctx = Pick<RuleContext, 'evalCp' | 'moveNumber' | 'materialBalance' | 'hintsUsed' | 'playerStreak' | 'nowMs'> & { botTime: number; playerTime: number }
const START: Ctx = { evalCp: 0, moveNumber: 1, materialBalance: 0, hintsUsed: 0, playerStreak: 0, nowMs: 0, botTime: 300, playerTime: 300 }
interface Entry { id: number; event: string; log: RuleActivation[]; skipped: Skipped[] }

export function Sandbox({ bot }: { bot: Bot }) {
  const [state, setState] = useState<AbilityState>(initialAbilityState)
  const [ctx, setCtx] = useState(START)
  const [clock, setClock] = useState(false)
  const [piece, setPiece] = useState<(typeof PIECES)[number][0]>('p')
  const [entries, setEntries] = useState<Entry[]>([])
  const [fx, setFx] = useState<{ id: number; effect: AbilityEffect; colour: string } | null>(null)
  const id = useRef(0)
  const settings = useStore((s) => s.settings)

  const fire = (event: string, events: GameEvent[], patch: Partial<Ctx> = {}) => {
    const next = { ...ctx, ...patch }
    const skipped: Skipped[] = []
    const r = processEvents(bot, state, events, { ...next, botTime: clock ? next.botTime : null, playerTime: clock ? next.playerTime : null }, skipped)
    setCtx(next); setState(r.state)
    const n = ++id.current
    if (events.length || r.log.length) setEntries((e) => [{ id: n, event, log: r.log, skipped }, ...e].slice(0, 60))
    for (const a of r.log) {
      const shown = announce(a)
      if (shown) setFx({ id: n, ...shown })
      if (a.says.length && settings.botVoices) say(a.says.join(' '), bot.voice, settings)
    }
  }
  const quality = (event: string, cls: 'best' | 'mistake' | 'blunder') => {
    const playerStreak = cls === 'best' ? ctx.playerStreak + 1 : 0
    fire(event, [{ type: 'playerQuality', cls }], { playerStreak })
  }
  const reset = () => { setState(initialAbilityState()); setCtx(START); setEntries([]); setFx(null) }

  const eff = effective(bot, state)
  const base = effective(bot, initialAbilityState())
  const lastSaid = entries.flatMap((e) => [...e.log].reverse()).find((a) => a.says.length)?.says.join(' ')
  const value = (label: string, now: string | number, was: string | number) => <tr className={now !== was ? 'changed' : ''}><td>{label}</td><td>{was}</td><td>{now}</td></tr>
  const groups: [string, [string, () => void][]][] = [
    ['Match', [
      ['Match starts', () => fire('Match starts', [{ type: 'matchStart' }])],
      ['Bot’s turn begins', () => fire(`Move ${ctx.moveNumber}: the bot’s turn begins`, [{ type: 'turnStart' }])],
      ['Bot moves', () => fire('The bot moves', [{ type: 'botMoved' }], { moveNumber: ctx.moveNumber + 1 })],
      ['10 seconds pass', () => fire('10 seconds pass', [], { nowMs: ctx.nowMs + 10_000, botTime: Math.max(0, ctx.botTime - 10) })]
    ]],
    ['Player', [
      ['Gives check', () => fire('The player gives check', [{ type: 'check', by: 'player' }])],
      ['Captures a piece', () => fire(`The player takes a ${PIECES.find((p) => p[0] === piece)![1]}`, [{ type: 'capture', by: 'player', piece }])],
      ['Excellent move', () => quality('The player finds the best move', 'best')], ['Mistake', () => quality('The player makes a mistake', 'mistake')], ['Blunder', () => quality('The player blunders', 'blunder')],
      ['Uses a hint', () => fire('The player uses a hint', [{ type: 'hint' }], { hintsUsed: ctx.hintsUsed + 1 })],
      ['Castles', () => fire('The player castles', [{ type: 'castling', by: 'player' }])], ['Promotes', () => fire('The player promotes', [{ type: 'promotion', by: 'player' }])]
    ]],
    ['Bot', [
      ['Gives check', () => fire('The bot gives check', [{ type: 'botMoved' }, { type: 'check', by: 'bot' }], { moveNumber: ctx.moveNumber + 1 })],
      ['Captures a piece', () => fire(`The bot takes a ${PIECES.find((p) => p[0] === piece)![1]}`, [{ type: 'botMoved' }, { type: 'capture', by: 'bot', piece }], { moveNumber: ctx.moveNumber + 1 })],
      ['Castles', () => fire('The bot castles', [{ type: 'botMoved' }, { type: 'castling', by: 'bot' }], { moveNumber: ctx.moveNumber + 1 })],
      ['Promotes', () => fire('The bot promotes', [{ type: 'botMoved' }, { type: 'promotion', by: 'bot' }], { moveNumber: ctx.moveNumber + 1 })]
    ]]
  ]

  return (
    <div className="sandbox" data-testid="sandbox">
      <div className="sandbox-events">
        {groups.map(([name, buttons]) => (
          <section key={name} aria-label={`${name} events`}><h4>{name}</h4><div className="row wrap">{buttons.map(([label, run]) => <Button key={label} kind="small" onClick={run}>{label}</Button>)}</div></section>
        ))}
        <div className="line"><span>Captured piece</span><Select label="Captured piece" value={piece} options={PIECES} onChange={setPiece} /></div>
        <h4>Situation</h4>
        <Field label="Evaluation" hint="Above 0 favours the bot"><Slider label="Evaluation" min={-1000} max={1000} step={50} value={ctx.evalCp} format={(v) => (v / 100).toFixed(1)} onChange={(evalCp) => fire(`The evaluation becomes ${(evalCp / 100).toFixed(1)}`, [{ type: 'evalChange', delta: evalCp - ctx.evalCp }], { evalCp })} /></Field>
        <Field label="Move number"><Slider label="Move number" min={1} max={80} value={ctx.moveNumber} onChange={(moveNumber) => setCtx({ ...ctx, moveNumber })} /></Field>
        <Field label="Bot’s material lead"><Slider label="Material lead" min={-20} max={20} value={ctx.materialBalance} onChange={(materialBalance) => setCtx({ ...ctx, materialBalance })} /></Field>
        <Field label="Play with clocks"><Toggle label="Play with clocks" value={clock} onChange={setClock} /></Field>
        {clock && <>
          <Field label="Bot’s time"><Slider label="Bot time" min={0} max={300} step={5} value={ctx.botTime} format={(v) => `${v} s`} onChange={(botTime) => fire(`The bot has ${botTime} seconds`, [], { botTime })} /></Field>
          <Field label="Player’s time"><Slider label="Player time" min={0} max={300} step={5} value={ctx.playerTime} format={(v) => `${v} s`} onChange={(playerTime) => fire(`The player has ${playerTime} seconds`, [], { playerTime })} /></Field>
        </>}
      </div>

      <div className="sandbox-state">
        <div className="sandbox-stage"><Avatar src={eff.avatar} /><div><strong data-testid="sandbox-elo">{eff.unrestricted ? 'MAX' : eff.elo}</strong><p>{lastSaid ? `“${lastSaid}”` : 'Trigger an event to see how this bot reacts.'}</p></div>{fx && settings.animationQuality !== 'off' && <EffectLayer key={fx.id} effect={fx.effect} colour={fx.colour} />}</div>
        <table className="table compact"><thead><tr><th>Setting</th><th>Normal</th><th>Now</th></tr></thead><tbody>
          {value('Elo', eff.unrestricted ? 'Unrestricted' : eff.elo, base.unrestricted ? 'Unrestricted' : base.elo)}
          {value('Blunder chance', eff.blundersEnabled ? `${eff.blunderProbability}%` : 'Off', base.blundersEnabled ? `${base.blunderProbability}%` : 'Off')}
          {value('Aggressiveness', eff.aggressiveness, base.aggressiveness)}{value('Thinking time', `${eff.thinkTimeMs} ms`, `${base.thinkTimeMs} ms`)}{value('Personality', eff.personality, base.personality)}
        </tbody></table>
        <div className="activations"><h4>Active effects ({state.effects.length})</h4>{state.effects.length === 0 && <small>None</small>}
          {state.effects.slice(-12).map((e) => <div key={e.uid} className="effect-row"><span>{describeAction(e.action)}<br /><small>{bot.abilities.find((a) => a.id === e.ruleId)?.name}</small></span><b>{describeExpiry(e, ctx.nowMs)}</b></div>)}</div>
        <EngineCheck bot={bot} eff={eff} />
      </div>

      <div className="sandbox-log">
        <div className="row"><h4>What happened</h4><Button kind="small" onClick={reset}>Start over</Button></div>
        <div role="log" aria-label="Ability log">
          {entries.length === 0 && <small>{bot.abilities.length ? 'Nothing yet.' : 'This bot has no abilities. Add one on the Abilities tab.'}</small>}
          {entries.map((e) => (
            <article key={e.id}><strong>{e.event}</strong>
              {e.log.map((a, i) => <p key={i} className={a.kind === 'expired' ? 'ended' : 'fired'}>{a.ruleName} {a.kind === 'expired' ? 'ended' : 'activated'} <b>{activationChange(a)}</b></p>)}
              {e.skipped.map((s, i) => <p key={`s${i}`} className="skipped">{s.ruleName} did not fire: {REASON[s.reason]}</p>)}
              {!e.log.length && !e.skipped.length && <p className="skipped">No ability listens for this.</p>}
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Asks the real engine for moves with the bot's current settings. */
function EngineCheck({ bot, eff }: { bot: Bot; eff: ReturnType<typeof effective> }) {
  const [fen, setFen] = useState<string>(POSITIONS[1][0])
  const [busy, setBusy] = useState(false)
  const [moves, setMoves] = useState<{ san: string; source: ChosenMove['source'] }[]>([])
  const alive = useRef(true)
  const max = useStore((s) => s.settings.maxThinkMs)
  const toast = useStore((s) => s.toast)
  useEffect(() => { alive.current = true; return () => { alive.current = false; api.engine.stop('white') } }, [])
  const run = async () => {
    setBusy(true); setMoves([])
    try {
      for (let i = 0; i < SAMPLES && alive.current; i++) {
        const m = await chooseMove({ engine: api.engine, role: 'white', bot, eff, startFen: fen, moves: [], history: [], chess: new Chess(fen), movetime: Math.min(eff.thinkTimeMs, max, 500) })
        if (!m || !alive.current) break
        setMoves((x) => [...x, { san: uciToMove(fen, m.uci)?.san ?? m.uci, source: m.source }])
      }
    } catch (e) { toast(errorText(e), 'error') }
    if (alive.current) setBusy(false)
  }
  const tally = [...new Map(moves.map((m) => [`${m.san} ${m.source}`, m])).entries()].map(([key, m]) => ({ key, ...m, n: moves.filter((x) => `${x.san} ${x.source}` === key).length })).sort((a, b) => b.n - a.n)
  return (
    <div className="engine-check"><h4>Ask Stockfish</h4>
      <div className="line"><Select label="Test position" value={fen} options={POSITIONS} onChange={(f) => { setFen(f); setMoves([]) }} /><Button kind="small" testId="sandbox-moves" disabled={busy} onClick={() => void run()}>{busy ? `Choosing ${moves.length + 1} of ${SAMPLES}` : `Choose ${SAMPLES} moves`}</Button></div>
      <ul data-testid="sandbox-tally">{tally.map((t) => <li key={t.key}><b>{t.san}</b> ×{t.n} <small>{SOURCE[t.source]}</small></li>)}</ul>
    </div>
  )
}
