import { useEffect, useMemo, useRef, useState } from 'react'
import type { Bot } from '@shared/schema'
import { Match } from '../game/match'
import { recordChampion, recordResult, roundRobin, standings, type Pairing } from '../game/tournament'
import { allBots, api, useStore } from '../store'
import { audio } from '../game/audio'
import { Avatar } from '../ui/art'
import { Board, kingSquare } from '../ui/Board'
import { Button, Choice, Field, NumberBox, Stage, Toggle } from '../ui/controls'
import { AbilityFeed, activationChange, EvalBar, Fighter, MoveList, useMatch, useVoices } from '../ui/hud'
import { eloLabel } from './Play'

type Finished = Pairing & { winner: 'w' | 'b' | null; reason: string }
interface Plan { kind: 'duel' | 'tournament'; bots: Bot[]; pairings: Pairing[]; auto: boolean }
const SPEEDS = [[1, '1×'], [3, '3×'], [10, '10×'], [50, 'Max']] as const

export function BattleScreen() {
  const [plan, setPlan] = useState<Plan | null>(null)
  return plan ? <Arena plan={plan} onExit={() => setPlan(null)} /> : <Setup onStart={setPlan} />
}

function Setup({ onStart }: { onStart: (p: Plan) => void }) {
  const { savedBots, leaderboard, saveLeaderboard, ask } = useStore()
  const bots = allBots(savedBots)
  const [mode, setMode] = useState<'duel' | 'tournament' | 'leaderboard'>('duel')
  const [pick, setPick] = useState<string[]>([bots[0].id, bots[1].id])
  const [cycles, setCycles] = useState(1)
  const [auto, setAuto] = useState(false)
  const chosen = pick.map((id) => bots.find((b) => b.id === id)).filter((b) => b !== undefined)
  const toggle = (id: string) => {
    audio.play('click')
    if (mode === 'duel') setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id].slice(-2))
    else setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id])
  }
  const games = mode === 'tournament' ? (chosen.length * (chosen.length - 1) * cycles) / 2 : 1
  const start = () => onStart(mode === 'duel'
    ? { kind: 'duel', bots: chosen, pairings: [{ white: chosen[0].id, black: chosen[1].id }], auto }
    : { kind: 'tournament', bots: chosen, pairings: roundRobin(chosen.map((b) => b.id), cycles), auto: true })
  const rows = Object.entries(leaderboard).map(([id, s]) => ({ id, ...s, games: s.wins + s.losses + s.draws, score: s.wins + s.draws / 2 })).sort((a, b) => b.score / (b.games || 1) - a.score / (a.games || 1) || b.games - a.games)
  return (
    <Stage title="Bot vs bot" subtitle="Every bot runs its own engine and its own abilities" className="battle-setup">
      <div className="battle-head">
        <Choice label="Mode" value={mode} onChange={(m) => { setMode(m); if (m === 'duel') setPick(pick.slice(0, 2)) }} options={[['duel', 'Duel'], ['tournament', 'Tournament'], ['leaderboard', 'Leaderboard']]} />
        {mode === 'duel' && <label className="inline">Automatic rematches<Toggle label="Automatic rematches" value={auto} onChange={setAuto} /></label>}
        {mode === 'tournament' && <Field label="Meetings per pair"><NumberBox label="Meetings per pair" value={cycles} min={1} max={10} onChange={setCycles} /></Field>}
      </div>
      {mode === 'leaderboard' ? (
        rows.length ? <>
          <table className="table"><thead><tr><th>#</th><th>Bot</th><th>Score</th><th>Won</th><th>Drawn</th><th>Lost</th><th>Abilities used</th><th>Titles</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td className="who"><Avatar src={r.avatar} />{r.name}</td><td>{Math.round((r.score / (r.games || 1)) * 100)}%</td><td>{r.wins}</td><td>{r.draws}</td><td>{r.losses}</td><td>{r.activations}</td><td>{r.tournamentsWon}</td></tr>)}</tbody></table>
          <Button onClick={() => ask({ title: 'Clear the leaderboard?', text: 'All bot battle statistics will be removed.', yes: 'Clear', danger: true, run: () => saveLeaderboard({}) })}>Clear leaderboard</Button>
        </> : <p className="notice">Results appear here after the first bot battle.</p>
      ) : <>
        <div className="roster wide">{bots.map((b) => {
          const at = pick.indexOf(b.id)
          return <button key={b.id} aria-pressed={at >= 0} className={`bot-card ${at >= 0 ? 'on' : ''}`} onClick={() => toggle(b.id)}><Avatar src={b.avatar} /><strong>{b.name}</strong><small>{eloLabel(b)}</small>{at >= 0 && mode === 'duel' && <em>{at === 0 ? 'White' : 'Black'}</em>}</button>
        })}</div>
        <div className="battle-go">
          <span>{mode === 'duel' ? (chosen.length === 2 ? `${chosen[0].name} against ${chosen[1].name}` : 'Choose two bots') : chosen.length < 3 ? 'Choose at least three bots' : `${chosen.length} bots, ${games} games`}</span>
          <Button kind="primary" testId="start-battle" disabled={mode === 'duel' ? chosen.length !== 2 : chosen.length < 3} onClick={start}>{mode === 'duel' ? 'Start battle' : 'Start tournament'}</Button>
        </div>
      </>}
    </Stage>
  )
}

function Arena({ plan, onExit }: { plan: Plan; onExit: () => void }) {
  const { info, ask } = useStore()
  const [speed, setSpeed] = useState(3)
  const [results, setResults] = useState<Finished[]>([])
  const [round, setRound] = useState(0)
  const [current, setCurrent] = useState<{ match: Match; round: number } | null>(null)
  // While the next game is being set up, the previous match must not be shown again.
  const match = current?.round === round ? current.match : null
  const speedRef = useRef(speed)
  const done = plan.kind === 'tournament' && results.length === plan.pairings.length
  const pairing = useMemo<Pairing>(() => {
    if (plan.kind === 'tournament') return plan.pairings[Math.min(round, plan.pairings.length - 1)]
    const p = plan.pairings[0]
    return round % 2 ? { white: p.black, black: p.white } : p
  }, [plan, round])

  useEffect(() => {
    const bot = (id: string) => plan.bots.find((b) => b.id === id)!
    const white = bot(pairing.white); const black = bot(pairing.black)
    const m = new Match({
      mode: 'battle', white: { kind: 'bot', bot: white }, black: { kind: 'bot', bot: black }, time: null, abilities: true, undo: 'off', hints: false,
      maxThinkMs: 3000, speed: speedRef.current, appVersion: info?.version ?? 'unknown', maxPlies: 400
    }, api.engine)
    let next: ReturnType<typeof setTimeout> | undefined
    m.onSignal((s) => {
      if (s.type === 'move' && speedRef.current <= 3) audio.play(s.check ? 'check' : s.move.captured ? 'capture' : 'move')
      if (s.type !== 'over') return
      const { saveMatch, leaderboard, saveLeaderboard } = useStore.getState()
      const rec = m.record()
      void saveMatch(rec)
      const count = (c: 'w' | 'b') => rec.activations.filter((a) => a.side === c && a.kind === 'activated').length
      let board = recordResult(leaderboard, white, black, s.result.winner, { w: count('w'), b: count('b') })
      setResults((r) => [...r, { ...pairing, winner: s.result.winner, reason: s.result.reason }])
      const lastGame = plan.kind === 'tournament' && round === plan.pairings.length - 1
      if (!lastGame && plan.auto) next = setTimeout(() => setRound((r) => r + 1), Math.max(400, 2500 / speedRef.current))
      if (lastGame) {
        audio.play('win')
        const final = standings(plan.bots.map((b) => b.id), [...resultsRef.current, { ...pairing, winner: s.result.winner, reason: s.result.reason }])
        // A shared first place awards no title.
        if (final[0].points > final[1].points || final[0].wins > final[1].wins) board = recordChampion(board, bot(final[0].id))
      }
      saveLeaderboard(board)
    })
    setCurrent({ match: m, round })
    useStore.setState({ live: m })
    return () => { clearTimeout(next); useStore.setState({ live: null }); m.dispose() }
  }, [plan, pairing, round, info])
  const resultsRef = useRef(results)
  useEffect(() => { resultsRef.current = results }, [results])

  const change = (s: number) => { setSpeed(s); speedRef.current = s; match?.setSpeed(s) }
  const exit = () => (done ? onExit() : ask({ title: 'Stop the battle?', text: 'The current game will not be saved. Finished games are kept.', yes: 'Stop', danger: true, run: onExit }))
  return match && <Show key={round} match={match} plan={plan} results={results} done={done} speed={speed} onSpeed={change} onExit={exit} onNext={() => setRound((r) => r + 1)} />
}

function Show({ match, plan, results, done, speed, onSpeed, onExit, onNext }: {
  match: Match; plan: Plan; results: Finished[]; done: boolean; speed: number; onSpeed: (s: number) => void; onExit: () => void; onNext: () => void
}) {
  const view = useMatch(match)
  const { config } = match
  // Before start(), so the greetings are heard.
  useVoices(match, speed > 3)
  useEffect(() => { match.start() }, [match])
  useEffect(() => api.app.onSuspend(() => match.pause()), [match])
  const last = view.moves.at(-1)
  const lastFrom = last?.from; const lastTo = last?.to
  const lastMove = useMemo(() => (lastFrom && lastTo ? { from: lastFrom, to: lastTo } : null), [lastFrom, lastTo])
  const check = useMemo(() => kingSquare(view.fen), [view.fen])
  const names = { w: config.white.kind === 'bot' ? config.white.bot.name : '', b: config.black.kind === 'bot' ? config.black.bot.name : '' }
  const name = (id: string) => plan.bots.find((b) => b.id === id)?.name ?? '?'
  const table = standings(plan.bots.map((b) => b.id), results)
  return (
    <section className="game battle">
      <aside className="game-left">
        <Fighter side="b" config={config.black} view={view} abilities />
        <Fighter side="w" config={config.white} view={view} abilities />
      </aside>
      <div className="game-board">
        <EvalBar value={view.evaluation} flipped={false} />
        <div className="board-frame">
          <Board fen={view.fen} lastMove={lastMove} captured={speed <= 3 && !!last?.captured} checkSquare={check} />
          <AbilityFeed match={match} muted={speed > 3} />
          {view.status === 'error' && <div className="paused"><h2>Engine problem</h2><p>{view.error}</p><Button kind="primary" onClick={() => match.retry()}>Restart engine</Button></div>}
          {view.result && <div className="battle-result" data-testid="battle-result"><strong>{view.result.winner === null ? 'Draw' : `${names[view.result.winner]} wins`}</strong><small>{view.result.reason}</small></div>}
        </div>
      </div>
      <aside className="game-right">
        <table className="table compact"><thead><tr><th>{plan.kind === 'tournament' ? 'Standings' : 'This session'}</th><th>W</th><th>D</th><th>L</th></tr></thead>
          <tbody>{table.map((s) => <tr key={s.id}><td>{name(s.id)}</td><td>{s.wins}</td><td>{s.draws}</td><td>{s.losses}</td></tr>)}</tbody></table>
        <p className="opening">{done ? `${table[0].points === table[1].points && table[0].wins === table[1].wins ? 'Shared first place' : `${name(table[0].id)} wins the tournament`}` : `Game ${results.length + (view.result ? 0 : 1)}${plan.kind === 'tournament' ? ` of ${plan.pairings.length}` : ''}`}</p>
        <MoveList moves={view.moves} />
        <div className="activations" aria-label="Ability history"><h4>Ability history</h4>
          {view.activations.length === 0 && <small>None yet</small>}
          {[...view.activations].reverse().map((a, i) => <div key={view.activations.length - i}><span>{Math.ceil(a.ply / 2) || 1}.</span> {names[a.side]}: {a.ruleName}{a.kind === 'expired' ? ' ended' : ''}<b>{activationChange(a)}</b></div>)}
        </div>
        <Choice label="Speed" value={speed} onChange={onSpeed} options={SPEEDS} />
        <div className="game-buttons">
          {view.result && !done && !plan.auto && <Button kind="primary" onClick={onNext}>Rematch</Button>}
          {!view.result && <Button onClick={() => (view.status === 'paused' ? match.resume() : match.pause())}>{view.status === 'paused' ? 'Resume' : 'Pause'}</Button>}
          <Button onClick={onExit}>{done ? 'Finish' : 'Stop'}</Button>
        </div>
      </aside>
    </section>
  )
}
