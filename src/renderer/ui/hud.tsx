// In-match interface parts, shared by the game, review and calculator screens.
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { Color, PieceSymbol } from 'chess.js'
import { formatEval, winPercent } from '@shared/analysis'
import { describeExpiry, type RuleActivation } from '@shared/rules'
import type { AbilityEffect, Activation, Bot, Eval, MoveClass } from '@shared/schema'
import { PIECE_VALUE } from '@shared/tactics'
import { audio } from '../game/audio'
import type { Match, MatchView, Notification, PlayedMove, SideConfig } from '../game/match'
import { hush, say } from '../game/voice'
import { useStore } from '../store'
import { Avatar } from './art'
import { CLASS_NAME, ClassIcon } from './marks'
import { Piece } from './pieces'

export const useMatch = (m: Match): MatchView => useSyncExternalStore(m.subscribe, m.getView)

/** Counts towards the target so Elo changes are visible as they happen. */
function useCount(target: number): number {
  const [shown, setShown] = useState(target)
  const value = useRef(target)
  useEffect(() => {
    if (value.current === target) return
    const from = value.current; const start = performance.now()
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 700)
      value.current = Math.round(from + (target - from) * (1 - (1 - p) ** 3))
      setShown(value.current)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return shown
}

export function EloReadout({ bot, view, side, abilities }: { bot: Bot; view: MatchView; side: Color; abilities: boolean }) {
  const eff = view.effective[side]!
  const elo = useCount(eff.elo)
  const diff = eff.elo - bot.startingElo
  return (
    <div className="elo" data-testid={`elo-${side}`} data-elo={eff.elo} data-unrestricted={eff.unrestricted}>
      <strong>{eff.unrestricted ? 'MAX' : elo}</strong>
      {!eff.unrestricted && eff.elo < 1320 && <span className="tag" title="Below 1320, strength is simulated from engine evaluations">simulated</span>}
      <small>start {bot.unrestricted ? 'MAX' : bot.startingElo}{abilities && !eff.unrestricted && diff !== 0 && <b className={diff > 0 ? 'up' : 'down'}>{diff > 0 ? '+' : ''}{diff}</b>}</small>
    </div>
  )
}

export function Clock({ ms, active }: { ms: number; active: boolean }) {
  const total = Math.max(0, ms)
  const s = total / 1000
  const text = s < 10 ? s.toFixed(1) : `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`
  return <div className={`clock ${active ? 'active' : ''} ${s < 20 ? 'low' : ''}`}>{text}</div>
}

export function Captured({ moves, by }: { moves: PlayedMove[]; by: Color }) {
  const theme = useStore((s) => s.settings.pieceTheme); const custom = useStore((s) => s.settings.customPieces)
  const value = (c: Color) => moves.reduce((s, m) => s + (m.color === c && m.captured ? PIECE_VALUE[m.captured] : 0), 0)
  const mine = moves.filter((m) => m.color === by && m.captured).map((m) => m.captured!).sort((a, b) => PIECE_VALUE[b] - PIECE_VALUE[a])
  const lead = value(by) - value(by === 'w' ? 'b' : 'w')
  return <div className="captured">{mine.map((p: PieceSymbol, i) => <span key={i}><Piece type={p} color={by === 'w' ? 'b' : 'w'} theme={theme} custom={custom} /></span>)}{lead > 0 && <b>+{lead}</b>}</div>
}

export function Fighter({ side, config, view, showClock = true, abilities }: { side: Color; config: SideConfig; view: MatchView; showClock?: boolean; abilities: boolean }) {
  const bot = config.kind === 'bot' ? config.bot : null
  const eff = view.effective[side]
  const speech = view.speech[side]
  const effects = bot ? view.abilities[side].effects : []
  const groups = [...new Set(effects.map((e) => e.ruleId))].map((id) => {
    const mine = effects.filter((e) => e.ruleId === id)
    return { id, name: bot!.abilities.find((a) => a.id === id)?.name ?? 'Ability', count: Math.max(1, Math.round(mine.length / Math.max(1, new Set(mine.map((m) => m.action)).size))), left: describeExpiry(mine[mine.length - 1], view.elapsedMs) }
  })
  return (
    <div className={`fighter ${view.turn === side && view.status === 'playing' ? 'turn' : ''}`}>
      <div className="fighter-main">
        <Avatar src={eff?.avatar ?? (config.kind === 'human' ? config.avatar : 'builtin:robot')} className={view.thinking === side ? 'thinking' : ''} />
        <div className="fighter-info">
          <h3>{bot ? bot.name : config.kind === 'human' ? config.name : ''}</h3>
          {bot ? <EloReadout bot={bot} view={view} side={side} abilities={abilities} /> : <small>{side === 'w' ? 'White' : 'Black'}</small>}
        </div>
      </div>
      <div className="fighter-row">
        <Captured moves={view.moves} by={side} />
        {showClock && view.clocks && <Clock ms={view.clocks[side]} active={view.turn === side && view.status === 'playing'} />}
      </div>
      {groups.length > 0 && <ul className="effects" aria-label="Active abilities">{groups.map((g) => <li key={g.id}><span>{g.name}{g.count > 1 ? ` ×${g.count}` : ''}</span><em>{g.left}</em></li>)}</ul>}
      {speech && <p key={speech.id} className="speech">{speech.text}</p>}
    </div>
  )
}

export function EvalBar({ value, flipped }: { value: Eval | null; flipped: boolean }) {
  const white = value ? winPercent(value) : 50
  return (
    <div className={`evalbar ${flipped ? 'flipped' : ''}`} role="img" aria-label={`Evaluation ${formatEval(value)}`} title={`Evaluation ${formatEval(value)} (White’s view)`}>
      <div style={{ height: `${white}%` }} /><span className={white >= 50 ? 'on-white' : 'on-black'}>{formatEval(value)}</span>
    </div>
  )
}

/** Excellent and good moves are common, so the list leaves them unmarked. */
const QUIET: readonly MoveClass[] = ['excellent', 'good']
export function MoveList({ moves, current, onSelect, marks }: { moves: { san: string; cls?: MoveClass }[]; current?: number; onSelect?: (ply: number) => void; marks?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const focus = current ?? moves.length
  useEffect(() => { ref.current?.querySelector('.now')?.scrollIntoView({ block: 'nearest' }) }, [focus, moves.length])
  return (
    <div className="moves" ref={ref} data-testid="moves">
      {moves.length === 0 && <p className="empty">No moves yet</p>}
      {moves.map((m, i) => (
        <span key={i} className="move-wrap">
          {i % 2 === 0 && <i>{i / 2 + 1}.</i>}
          <button tabIndex={onSelect ? 0 : -1} className={`${i + 1 === focus ? 'now' : ''} ${marks && m.cls ? `cls-${m.cls}` : ''}`} onClick={() => onSelect?.(i + 1)}>
            {marks && m.cls && !QUIET.includes(m.cls) ? <ClassIcon cls={m.cls} className="mini" /> : null}{m.san}
            {marks && m.cls ? <span className="sr-only"> ({CLASS_NAME[m.cls]})</span> : null}
          </button>
        </span>
      ))}
    </div>
  )
}

/** Short text for an ability's effect on strength. */
export const activationChange = (a: Pick<Activation, 'kind' | 'unrestricted' | 'eloBefore' | 'eloAfter'>): string =>
  a.unrestricted && a.kind === 'activated' ? 'MAX' : a.eloAfter !== a.eloBefore ? `${a.eloAfter > a.eloBefore ? '+' : ''}${a.eloAfter - a.eloBefore}` : ''

const toneOf = (a: RuleActivation): 'up' | 'down' | 'same' => (a.unrestricted && !a.wasUnrestricted ? 'up' : a.eloAfter > a.eloBefore ? 'up' : a.eloAfter < a.eloBefore ? 'down' : 'same')

/** Plays the sound the player chose for this ability and returns its visual effect. */
export function announce(a: RuleActivation): { effect: AbilityEffect; colour: string } | null {
  if (a.kind === 'expired') return null
  const tone = toneOf(a)
  audio.playAbility(a.sound, tone !== 'down')
  const effect = a.effect === 'auto' ? ({ up: 'shockwave', down: 'shake', same: 'flash' } as const)[tone] : a.effect
  return { effect, colour: a.colour || { up: '#2ed39a', down: '#e5484d', same: '#8fb8ff' }[tone] }
}

/** One-shot visual effect. Give it a new key to play it again. */
export function EffectLayer({ effect, colour }: { effect: AbilityEffect; colour: string }) {
  if (effect === 'none' || effect === 'auto') return null
  return (
    <div className={`fx fx-${effect}`} data-testid="ability-effect" data-effect={effect} style={{ '--fx': colour } as CSSProperties} aria-hidden="true">
      {effect === 'embers' && Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 53) % 500}ms`, '--x': `${((i * 29) % 12) - 6}rem` } as CSSProperties} />)}
      {effect === 'lightning' && <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M62 0L44 34L57 38L34 70L48 73L30 100" /><path d="M44 34L26 46M48 73L66 88" /></svg>}
    </div>
  )
}

/** Reads a bot's lines aloud when the player has switched voices on. */
export function useVoices(match: Match, quiet = false): void {
  useEffect(() => {
    const off = match.onSignal((s) => {
      const { settings } = useStore.getState()
      if (s.type !== 'speech' || quiet || !settings.botVoices) return
      const side = s.side === 'w' ? match.config.white : match.config.black
      if (side.kind === 'bot') say(s.text, side.bot.voice, settings)
    })
    return () => { off(); hush() }
  }, [match, quiet])
}

/** Big animated announcements, plus the full-screen awakening. */
export function AbilityFeed({ match, muted }: { match: Match; muted?: boolean }) {
  const [fx, setFx] = useState<{ id: number; effect: AbilityEffect; colour: string } | null>(null)
  const [notes, setNotes] = useState<Notification[]>([])
  const [awakening, setAwakening] = useState<Notification | null>(null)
  const quality = useStore((s) => s.settings.animationQuality)
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const later = (f: () => void, ms: number) => { const t = setTimeout(() => { timers.delete(t); f() }, ms); timers.add(t) }
    const off = match.onSignal((s) => {
      if (s.type !== 'notification') return
      const { note } = s; const a = note.activation
      if (a.unrestricted && a.wasUnrestricted) return
      if (a.kind === 'activated' && a.cinematic === 'awakening' && quality !== 'off' && !muted) {
        setAwakening(note); audio.play('awaken'); if (a.sound !== 'auto') audio.playAbility(a.sound, true); later(() => setAwakening(null), 2800)
        return
      }
      if (!muted) {
        const shown = announce(a)
        if (shown && quality !== 'off') setFx({ id: note.id, ...shown })
      }
      setNotes((n) => [...n.slice(-2), note]); later(() => setNotes((n) => n.filter((x) => x.id !== note.id)), 3200)
    })
    return () => { off(); timers.forEach(clearTimeout) }
  }, [match, muted, quality])
  return (
    <>
      {fx && <EffectLayer key={fx.id} effect={fx.effect} colour={fx.colour} />}
      <div className="feed" role="status">
        {notes.map((n) => {
          const a = n.activation; const diff = a.eloAfter - a.eloBefore
          const tone = a.kind === 'expired' ? 'fade' : a.unrestricted || diff > 0 ? 'up' : diff < 0 ? 'down' : 'same'
          return (
            <div key={n.id} className={`note ${tone}`} data-testid="ability-note">
              <Avatar src={n.avatar} />
              <div><small>{a.ruleName}{a.kind === 'expired' ? ' has ended' : ''}</small>
                <strong>{n.name} {a.kind === 'expired' ? 'settles down' : a.unrestricted && diff === 0 ? 'is unleashed' : diff > 0 ? 'has become stronger' : diff < 0 ? 'has become weaker' : 'changes tactics'}</strong></div>
              {a.unrestricted && a.kind === 'activated' ? <b>MAX</b> : diff !== 0 && <b>{diff > 0 ? '+' : ''}{diff} Elo</b>}
            </div>
          )
        })}
      </div>
      {awakening && (
        <div className="awakening" data-testid="awakening" aria-live="assertive">
          <div className="rays" /><Avatar src={awakening.avatar} /><h2>{awakening.activation.ruleName}</h2><p>{awakening.name} — unrestricted Stockfish</p>
        </div>
      )}
    </>
  )
}
