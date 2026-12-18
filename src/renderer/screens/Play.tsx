import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BOARD_THEMES, ELO_MAX, ELO_MIN, NATIVE_ELO_MIN, PIECE_THEMES, type Bot } from '@shared/schema'
import {
  CATEGORIES, DIFFICULTIES, RATING_NOTES, botCategory, categoryFor, difficultyOf, ratingKind, selectRoster, strengthChanges, toggleFavourite,
  type BotCategory, type Difficulty, type RosterView
} from '@shared/roster'
import type { MatchConfig, TimeControl } from '../game/match'
import { audio } from '../game/audio'
import { allBots, allCoaches, isBuiltin, useStore } from '../store'
import { Avatar } from '../ui/art'
import { Button, Choice, Field, Select, Slider, Stage, Toggle } from '../ui/controls'
import { describeRule } from '../ui/RuleBuilder'

export const TIMES: TimeControl[] = ([[1, 0], [3, 2], [5, 0], [10, 0], [15, 10], [30, 0]] as const).map(([m, i]) => ({ baseMs: m * 60_000, incMs: i * 1000, label: `${m}+${i}` }))
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const COLUMNS = 4

interface Setup { botId: string; elo: Record<string, number>; color: 'w' | 'b' | 'random'; time: string; hints: boolean; evalBar: boolean; undo: MatchConfig['undo']; coachId: string; abilities: boolean; category?: RosterView['category']; difficulty?: RosterView['difficulty'] }
const DEFAULT: Setup = { botId: 'classic-scout', elo: {}, color: 'w', time: 'none', hints: true, evalBar: true, undo: 'unlimited', coachId: 'coach-oakley', abilities: true }
const remembered = (): Setup => { try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem('play-setup') ?? '{}') as Partial<Setup>) } } catch { return DEFAULT } }

/** Preselects an opponent, and the tab that holds it, for the next visit to this screen. */
export const rememberOpponent = (botId: string): void => localStorage.setItem('play-setup', JSON.stringify({ ...remembered(), botId, category: undefined }))

export const eloLabel = (b: Bot, elo = b.startingElo): string => (b.unrestricted ? 'Unrestricted' : `${elo} Elo`)
const CATEGORY_NAMES: Record<BotCategory, string> = { classic: 'Classic bot', ability: 'Ability bot', custom: 'Custom bot' }

export function PlayScreen() {
  const { savedBots, savedCoaches, settings, updateSettings, go, info, unfinished, ask, saveUnfinished } = useStore()
  const [s, setS] = useState(remembered)
  const set = (p: Partial<Setup>) => setS((x) => ({ ...x, ...p }))
  const bots = allBots(savedBots); const coaches = allCoaches(savedCoaches)
  const bot = bots.find((b) => b.id === s.botId) ?? bots[0]
  const view: RosterView = { category: s.category ?? categoryFor(bot, isBuiltin), difficulty: s.difficulty ?? 'all', query: '' }
  const [query, setQuery] = useState('')
  const shown = selectRoster(bots, { ...view, query }, isBuiltin, settings.favouriteBots)
  // Classic bots play at their own rating. Others start where the player sets them.
  const fixed = bot.classic || bot.unrestricted
  const elo = fixed ? bot.startingElo : Math.min(bot.maxElo, Math.max(bot.minElo, s.elo[bot.id] ?? bot.startingElo))
  const favourite = settings.favouriteBots.includes(bot.id)
  const grid = useRef<HTMLDivElement>(null)

  const choose = (id: string) => { if (id !== bot.id) audio.play('hover'); set({ botId: id }) }
  const setView = (p: Partial<Pick<RosterView, 'category' | 'difficulty'>>) => {
    const next = { ...view, ...p }
    const list = selectRoster(bots, { ...next, query }, isBuiltin, settings.favouriteBots)
    // Like a game's character select, the cursor moves into the new list.
    set({ category: next.category, difficulty: next.difficulty, ...(list.length && !list.some((b) => b.id === bot.id) ? { botId: list[0].id } : {}) })
  }
  const star = (id: string) => updateSettings({ favouriteBots: toggleFavourite(settings.favouriteBots, id) })

  const start = () => {
    localStorage.setItem('play-setup', JSON.stringify(s))
    const color = s.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color
    const human = { kind: 'human' as const, name: settings.playerName, avatar: settings.playerAvatar }
    const foe = { kind: 'bot' as const, bot: { ...bot, startingElo: elo } }
    go({
      name: 'game', key: Date.now(), evalBar: s.evalBar,
      config: {
        mode: 'play', white: color === 'w' ? human : foe, black: color === 'w' ? foe : human, time: TIMES.find((t) => t.label === s.time) ?? null,
        coach: coaches.find((c) => c.id === s.coachId) ?? null, abilities: s.abilities && !bot.classic, undo: s.undo, hints: s.hints, maxThinkMs: settings.maxThinkMs, appVersion: info?.version ?? 'unknown'
      }
    })
  }
  const begin = () => (unfinished ? ask({ title: 'Start a new match?', text: `Your unfinished match against ${unfinished.bot.name} will be replaced.`, yes: 'Start new match', danger: true, run: () => { saveUnfinished(null); start() } }) : start())

  // Arrow keys move through the roster like a game menu. Enter starts the match.
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || !shown.length) return
    const at = Math.max(0, shown.findIndex((b) => b.id === bot.id))
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[e.key]
    if (step !== undefined) {
      e.preventDefault()
      const next = shown[Math.min(shown.length - 1, Math.max(0, at + step))]
      choose(next.id)
      grid.current?.querySelector<HTMLElement>(`[data-bot="${next.id}"]`)?.focus()
    } else if (e.key === 'Enter' && (e.target as HTMLElement).dataset.bot) { e.preventDefault(); begin() }
  }
  useEffect(() => { grid.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' }) }, [bot.id])

  return (
    <Stage title="Choose your opponent" subtitle="Classic bots keep one strength. Ability bots change during the match." className="play">
      <div className="roster-side">
        <div className="char-tabs" role="tablist" aria-label="Opponent type">
          {CATEGORIES.map(([id, name]) => (
            <button key={id} role="tab" aria-selected={view.category === id} className={view.category === id ? 'on' : ''} onClick={() => setView({ category: id })}>
              {id === 'favourites' ? `★ ${name}` : name}<small>{id === 'favourites' ? bots.filter((b) => settings.favouriteBots.includes(b.id)).length : bots.filter((b) => botCategory(b, isBuiltin) === id).length}</small>
            </button>
          ))}
        </div>
        <div className="char-filters">
          <Choice label="Difficulty" value={view.difficulty} onChange={(difficulty: Difficulty | 'all') => setView({ difficulty })} options={[['all', 'All'], ...DIFFICULTIES.map(([id, name]) => [id, name] as const)]} />
          {bots.length > 16 && <input type="search" aria-label="Search opponents" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />}
        </div>
        <div className="char-grid" role="radiogroup" aria-label="Opponent" ref={grid} onKeyDown={onKey} key={`${view.category}-${view.difficulty}`}>
          {shown.map((b, i) => {
            const fav = settings.favouriteBots.includes(b.id)
            return (
              <div key={b.id} className="char-slot" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                <button role="radio" aria-checked={b.id === bot.id} tabIndex={b.id === bot.id ? 0 : -1} data-bot={b.id} className={`char-card ${b.id === bot.id ? 'on' : ''}`} onClick={() => choose(b.id)} onDoubleClick={begin} aria-label={`${b.name}, ${eloLabel(b)}`}>
                  <Avatar src={b.avatar} />
                  <strong>{b.name}</strong>
                  <small>{eloLabel(b)}{ratingKind(b) === 'simulated' && <i title={RATING_NOTES.simulated}>sim</i>}{strengthChanges(b) && <i title="Strength changes during the match">±</i>}</small>
                  <Pips d={difficultyOf(b)} />
                </button>
                <button className={`fav ${fav ? 'on' : ''}`} aria-pressed={fav} aria-label={`Favourite ${b.name}`} title={fav ? 'Remove from favourites' : 'Add to favourites'} onClick={() => star(b.id)}>★</button>
              </div>
            )
          })}
          {!shown.length && <p className="notice char-empty">{view.category === 'favourites' ? 'Star a bot to keep it here.' : view.category === 'custom' && view.difficulty === 'all' ? 'Bots you make or import appear here.' : 'No bot in this tab matches the filter.'}
            {view.category === 'custom' && <Button kind="small" onClick={() => go({ name: 'bots' })}>Open the bot creator</Button>}</p>}
        </div>
      </div>

      <Profile bot={bot} elo={elo} favourite={favourite} onStar={() => star(bot.id)} abilitiesOn={s.abilities} />

      <div className="play-side">
        {!fixed && <Field label="Start at" hint={elo < NATIVE_ELO_MIN ? 'Simulated rating' : 'Stockfish rated'}><Slider label="Starting Elo" value={elo} min={Math.max(ELO_MIN, bot.minElo)} max={Math.min(ELO_MAX, bot.maxElo)} step={10} onChange={(v) => set({ elo: { ...s.elo, [bot.id]: v } })} /></Field>}
        <Field label="Play as"><Choice label="Play as" value={s.color} onChange={(color) => set({ color })} options={[['w', 'White'], ['random', 'Random'], ['b', 'Black']]} /></Field>
        <Field label="Time"><Select label="Time control" value={s.time} onChange={(time) => set({ time })} options={[['none', 'No clock'], ...TIMES.map((t) => [t.label, `${t.label} minutes`] as const)]} /></Field>
        <Field label="Undo"><Select label="Undo" value={s.undo} onChange={(undo) => set({ undo })} options={[['off', 'Off'], ['limited', '3 per match'], ['unlimited', 'Unlimited']]} /></Field>
        <Field label="Coach"><Select label="Coach" value={s.coachId} onChange={(coachId) => set({ coachId })} options={[['', 'No coach'], ...coaches.map((c) => [c.id, c.name] as const)]} /></Field>
        <Field label="Board"><Select label="Board theme" value={settings.boardTheme} onChange={(boardTheme) => updateSettings({ boardTheme })} options={BOARD_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
        <Field label="Pieces"><Select label="Piece theme" value={settings.pieceTheme} onChange={(pieceTheme) => updateSettings({ pieceTheme })} options={PIECE_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
        <div className="toggles">
          {!bot.classic && bot.abilities.length > 0 && <label>Abilities<Toggle label="Dynamic abilities" value={s.abilities} onChange={(abilities) => set({ abilities })} /></label>}
          <label>Hints<Toggle label="Hints" value={s.hints} onChange={(hints) => set({ hints })} /></label>
          <label>Eval bar<Toggle label="Evaluation bar" value={s.evalBar} onChange={(evalBar) => set({ evalBar })} /></label>
        </div>
        <Button kind="primary" onClick={begin} testId="start-match">Fight</Button>
      </div>
    </Stage>
  )
}

function Pips({ d }: { d: Difficulty }) {
  const n = DIFFICULTIES.findIndex(([id]) => id === d) + 1
  return <span className={`pips d-${d}`} aria-hidden="true">{DIFFICULTIES.map(([id], i) => <i key={id} className={i < n ? 'on' : ''} />)}</span>
}

function Meter({ label, value }: { label: string; value: number }) {
  return <div className="meter"><span>{label}</span><b><i style={{ width: `${value}%` }} /></b></div>
}

function Profile({ bot, elo, favourite, onStar, abilitiesOn }: { bot: Bot; elo: number; favourite: boolean; onStar: () => void; abilitiesOn: boolean }) {
  const kind = ratingKind({ ...bot, startingElo: elo })
  const category = botCategory(bot, isBuiltin)
  const changes = strengthChanges(bot)
  const quote = bot.dialogue.greeting?.find((l) => l.trim())
  const difficulty = DIFFICULTIES.find(([id]) => id === difficultyOf({ ...bot, startingElo: elo }))![1]
  return (
    <section className="char-profile" key={bot.id} aria-label={`${bot.name} profile`} data-testid="opponent-profile">
      <div className="portrait"><Avatar src={bot.avatar} label={bot.name} /></div>
      <div className="profile-head">
        <small>{CATEGORY_NAMES[category]}{category === 'custom' ? (bot.classic ? ' · classic' : bot.abilities.length ? ' · abilities' : '') : ''}</small>
        <div className="profile-title"><h2>{bot.name}</h2><button className={`fav big ${favourite ? 'on' : ''}`} aria-pressed={favourite} aria-label={favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={onStar}>★</button></div>
        <div className="profile-rating" data-testid="profile-rating">
          <strong>{bot.unrestricted ? 'Unrestricted' : elo}</strong>{!bot.unrestricted && <span>Elo</span>}
          <em className={`rating-${kind}`}>{RATING_NOTES[kind]}</em>
        </div>
      </div>
      <ul className="badges">
        <li>{difficulty}</li><li>{cap(bot.personality)}</li>
        <li className={changes ? 'warn' : 'steady'}>{changes ? (abilitiesOn ? 'Strength changes during the match' : 'Abilities off: fixed strength') : 'Fixed strength'}</li>
      </ul>
      {quote && <blockquote>“{quote}”</blockquote>}
      <p className="profile-text">{bot.description || 'No description.'}</p>
      {bot.unrestricted ? <p className="muted">Plays Stockfish’s first choice. Style settings have no effect.</p> : (
        <div className="meters"><Meter label="Aggression" value={bot.aggressiveness} /><Meter label="Sacrifices" value={bot.sacrifice} /><Meter label="Risk" value={bot.riskTolerance} /></div>
      )}
      {bot.abilities.length > 0 && (
        <ul className={`ability-list ${abilitiesOn ? '' : 'off'}`} aria-label="Abilities">
          {bot.abilities.filter((a) => a.enabled).map((a) => <li key={a.id}><strong>{a.name}</strong><small>{describeRule(a)}</small></li>)}
        </ul>
      )}
    </section>
  )
}
