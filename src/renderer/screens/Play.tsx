import { useState } from 'react'
import { BOARD_THEMES, ELO_MAX, ELO_MIN, NATIVE_ELO_MIN, PIECE_THEMES, type Bot } from '@shared/schema'
import { matchesText } from '@shared/library'
import type { MatchConfig, TimeControl } from '../game/match'
import { allBots, allCoaches, useStore } from '../store'
import { Avatar } from '../ui/art'
import { Board } from '../ui/Board'
import { Button, Choice, Field, Select, Slider, Stage, Toggle } from '../ui/controls'

export const TIMES: TimeControl[] = ([[1, 0], [3, 2], [5, 0], [10, 0], [15, 10], [30, 0]] as const).map(([m, i]) => ({ baseMs: m * 60_000, incMs: i * 1000, label: `${m}+${i}` }))
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

interface Setup { botId: string; elo: Record<string, number>; color: 'w' | 'b' | 'random'; time: string; hints: boolean; evalBar: boolean; undo: MatchConfig['undo']; coachId: string; abilities: boolean }
const DEFAULT: Setup = { botId: 'evil-rozman', elo: {}, color: 'w', time: 'none', hints: true, evalBar: true, undo: 'unlimited', coachId: 'coach-oakley', abilities: true }
const remembered = (): Setup => { try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem('play-setup') ?? '{}') as Partial<Setup>) } } catch { return DEFAULT } }

/** Preselects an opponent for the next visit to this screen. */
export const rememberOpponent = (botId: string): void => localStorage.setItem('play-setup', JSON.stringify({ ...remembered(), botId }))

export const eloLabel = (b: Bot, elo = b.startingElo): string => (b.unrestricted ? 'Unrestricted' : `${elo} Elo`)

export function PlayScreen() {
  const { savedBots, savedCoaches, settings, updateSettings, go, info, unfinished, ask, saveUnfinished } = useStore()
  const [query, setQuery] = useState('')
  const [s, setS] = useState(remembered)
  const set = (p: Partial<Setup>) => setS((x) => ({ ...x, ...p }))
  const bots = allBots(savedBots); const coaches = allCoaches(savedCoaches)
  const bot = bots.find((b) => b.id === s.botId) ?? bots[0]
  const elo = Math.min(bot.maxElo, Math.max(bot.minElo, s.elo[bot.id] ?? bot.startingElo))

  const start = () => {
    localStorage.setItem('play-setup', JSON.stringify(s))
    const color = s.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color
    const human = { kind: 'human' as const, name: settings.playerName, avatar: settings.playerAvatar }
    const foe = { kind: 'bot' as const, bot: { ...bot, startingElo: elo } }
    go({
      name: 'game', key: Date.now(), evalBar: s.evalBar,
      config: {
        mode: 'play', white: color === 'w' ? human : foe, black: color === 'w' ? foe : human, time: TIMES.find((t) => t.label === s.time) ?? null,
        coach: coaches.find((c) => c.id === s.coachId) ?? null, abilities: s.abilities, undo: s.undo, hints: s.hints, maxThinkMs: settings.maxThinkMs, appVersion: info?.version ?? 'unknown'
      }
    })
  }

  const begin = () => (unfinished ? ask({ title: 'Start a new match?', text: `Your unfinished match against ${unfinished.bot.name} will be replaced.`, yes: 'Start new match', danger: true, run: () => { saveUnfinished(null); start() } }) : start())

  return (
    <Stage title="Choose your opponent" className="play">
      <div className="roster-side">
      {bots.length > 9 && <input type="search" aria-label="Search opponents" placeholder="Search opponents" value={query} onChange={(e) => setQuery(e.target.value)} />}
      <div className="roster" role="radiogroup" aria-label="Opponent">
        {bots.filter((b) => matchesText(query, b.name, b.description)).map((b) => (
          <button key={b.id} role="radio" aria-checked={b.id === bot.id} className={`bot-card ${b.id === bot.id ? 'on' : ''}`} onClick={() => set({ botId: b.id })}>
            <Avatar src={b.avatar} /><strong>{b.name}</strong><small>{eloLabel(b)}</small>
          </button>
        ))}
      </div></div>
      <div className="play-detail">
        <div className="versus"><Avatar src={bot.avatar} /><div><h2>{bot.name}</h2><p>{bot.description || 'No description.'}</p></div></div>
        {bot.abilities.length > 0 && <ul className={`ability-tags ${s.abilities ? '' : 'off'}`}>{bot.abilities.filter((a) => a.enabled).map((a) => <li key={a.id}>{a.name}</li>)}</ul>}
        {bot.unrestricted ? <Field label="Strength"><span>Full Stockfish strength within your engine settings</span></Field> : (
          <Field label="Starting Elo" hint={elo < NATIVE_ELO_MIN ? 'Simulated rating' : 'Stockfish rated strength'}><Slider label="Starting Elo" value={elo} min={Math.max(ELO_MIN, bot.minElo)} max={Math.min(ELO_MAX, bot.maxElo)} step={10} onChange={(v) => set({ elo: { ...s.elo, [bot.id]: v } })} /></Field>
        )}
        <Field label="Play as"><Choice label="Play as" value={s.color} onChange={(color) => set({ color })} options={[['w', 'White'], ['random', 'Random'], ['b', 'Black']]} /></Field>
        <Field label="Time" hint="minutes + seconds per move"><Choice label="Time control" value={s.time} onChange={(time) => set({ time })} options={[['none', 'No clock'], ...TIMES.map((t) => [t.label, t.label] as const)]} /></Field>
        <Field label="Undo"><Choice label="Undo" value={s.undo} onChange={(undo) => set({ undo })} options={[['off', 'Off'], ['limited', '3 per match'], ['unlimited', 'Unlimited']]} /></Field>
        <Field label="Coach"><Select label="Coach" value={s.coachId} onChange={(coachId) => set({ coachId })} options={[['', 'No coach'], ...coaches.map((c) => [c.id, c.name] as const)]} /></Field>
        <div className="toggles">
          <label>Abilities<Toggle label="Dynamic abilities" value={s.abilities} onChange={(abilities) => set({ abilities })} /></label>
          <label>Hints<Toggle label="Hints" value={s.hints} onChange={(hints) => set({ hints })} /></label>
          <label>Evaluation bar<Toggle label="Evaluation bar" value={s.evalBar} onChange={(evalBar) => set({ evalBar })} /></label>
        </div>
      </div>
      <div className="play-side">
        <div className="preview"><Board fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" flipped={s.color === 'b'} /></div>
        <Field label="Board"><Select label="Board theme" value={settings.boardTheme} onChange={(boardTheme) => updateSettings({ boardTheme })} options={BOARD_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
        <Field label="Pieces"><Select label="Piece theme" value={settings.pieceTheme} onChange={(pieceTheme) => updateSettings({ pieceTheme })} options={PIECE_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
        <Button kind="primary" onClick={begin} testId="start-match">Start match</Button>
      </div>
    </Stage>
  )
}
