import { useCallback, useEffect, useMemo, useState } from 'react'
import { nameOpening } from '@shared/openings'
import { audio } from '../game/audio'
import type { Unfinished } from '@shared/schema'
import { Match, type MatchConfig } from '../game/match'
import { api, errorText, useStore } from '../store'
import { Avatar } from '../ui/art'
import { Board, kingSquare } from '../ui/Board'
import { Button, Modal, plural } from '../ui/controls'
import { AbilityFeed, EvalBar, Fighter, MoveList, useMatch, useVoices } from '../ui/hud'
import { Versus } from '../ui/Versus'

/** The controller is created in an effect, so it always has a matching dispose. */
export function GameScreen({ config, evalBar, restore }: { config: MatchConfig; evalBar: boolean; restore?: Unfinished }) {
  const [match, setMatch] = useState<Match | null>(null)
  const animated = useStore((s) => s.settings.animationQuality !== 'off')
  const [intro, setIntro] = useState(animated && !restore)
  useEffect(() => {
    let m: Match
    try { m = new Match(config, api.engine, { restore }) } catch (e) {
      // A save that cannot be replayed goes to the trash folder; the menu stays usable.
      const s = useStore.getState()
      s.toast(`This match could not be resumed. ${errorText(e)}`, 'error'); s.saveUnfinished(null); s.go({ name: 'menu' })
      return
    }
    setMatch(m)
    useStore.setState({ live: m })
    audio.play('start')
    return () => { useStore.setState({ live: null }); m.dispose() }
  }, [config, restore])
  if (!match) return null
  return intro ? <Versus config={config} onDone={() => setIntro(false)} /> : <Playing match={match} evalBar={evalBar} />
}

/** Seconds between saves while a clock is running. Every move is saved at once. */
const AUTOSAVE_MS = 5000

function Playing({ match, evalBar }: { match: Match; evalBar: boolean }) {
  const { config } = match
  const human = config.white.kind === 'human' ? 'w' : 'b'
  const view = useMatch(match)
  const { go, ask, saveMatch, saveUnfinished } = useStore()
  const [flipped, setFlipped] = useState(human === 'b')
  const [showEval, setShowEval] = useState(evalBar)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [closed, setClosed] = useState(false)
  useVoices(match) // before start(), so the greeting is heard

  useEffect(() => {
    const off = match.onSignal((s) => {
      if (s.type === 'move') audio.play(s.check ? 'check' : s.move.captured ? 'capture' : 'move')
      else if (s.type === 'hint') audio.play('hint')
      else if (s.type === 'over') {
        audio.play(s.result.winner === null ? 'draw' : s.result.winner === human ? 'win' : 'lose')
        const record = match.record()
        saveUnfinished(null)
        if (record.moves.length) { setSavedId(record.id); void saveMatch(record) }
      }
    })
    match.start()
    return off
  }, [match, human, saveMatch, saveUnfinished])

  // Autosave: after every change that matters, and regularly while a clock runs.
  const save = useCallback(() => { const u = match.serialise(showEval); if (u) saveUnfinished(u) }, [match, saveUnfinished, showEval])
  const reviewed = view.moves.filter((m) => m.cls).length
  useEffect(() => { save() }, [save, view.moves.length, reviewed, view.status, view.hintsUsed, view.undosLeft])
  const clocked = view.clocks !== null && view.status === 'playing'
  useEffect(() => { if (!clocked) return; const t = setInterval(save, AUTOSAVE_MS); return () => clearInterval(t) }, [clocked, save])

  useEffect(() => api.app.onSuspend(() => match.pause()), [match])

  const live = view.status === 'playing' || view.status === 'paused' || view.status === 'error'
  const restart = () => go({ name: 'game', config: { ...config }, evalBar: showEval, key: Date.now() })
  const abandon = (then: () => void) => () => { saveUnfinished(null); then() }
  const restartGame = () => (live && view.moves.length ? ask({ title: 'Restart this match?', text: 'The current game will be abandoned.', yes: 'Restart', danger: true, run: abandon(restart) }) : restart())
  const toMenu = () => go({ name: 'menu' })
  const leave = () => (live && view.moves.length ? ask({
    title: 'Leave this match?', text: 'You can save it and continue later from the main menu, or abandon it.', yes: 'Abandon', danger: true, run: abandon(toMenu),
    other: { label: 'Save and leave', run: () => { save(); toMenu() } }
  }) : toMenu())

  const myTurn = view.status === 'playing' && view.turn === human
  const legal = useCallback((from: string) => match.legalMoves(from).map((m) => ({ to: m.to, promotion: m.promotion, capture: !!m.captured })), [match])
  const onMove = useCallback((f: string, t: string, p?: string) => { match.playerMove(f, t, p) }, [match])
  const last = view.moves.at(-1)
  const lastFrom = last?.from; const lastTo = last?.to
  const lastMove = useMemo(() => (lastFrom && lastTo ? { from: lastFrom, to: lastTo } : null), [lastFrom, lastTo])
  const check = useMemo(() => kingSquare(view.fen), [view.fen])
  const opening = useMemo(() => nameOpening(view.moves.map((m) => m.san)), [view.moves])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-veil') || e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'Escape' || e.key === 'p') { if (match.getView().status === 'playing') match.pause() }
      else if (e.key === 'f') setFlipped((x) => !x)
      else if (e.key === 'h') void match.requestHint()
      else if (e.key === 'z') match.undo()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [match])

  const sides = flipped ? ({ top: 'w', bottom: 'b' } as const) : ({ top: 'b', bottom: 'w' } as const)
  const cfg = (c: 'w' | 'b') => (c === 'w' ? config.white : config.black)
  const title = view.result && (view.result.winner === null ? 'Draw' : view.result.winner === human ? 'Victory' : 'Defeat')

  return (
    <section className="game">
      <aside className="game-left">
        <Fighter side={sides.top} config={cfg(sides.top)} view={view} abilities={config.abilities} />
        {config.coach && (
          <div className={`coach ${view.coach?.tone ?? ''}`}>
            <Avatar src={config.coach.avatar} /><div><h4>{config.coach.name}</h4><p key={view.coach?.id} data-testid="coach-text">{view.coach?.text ?? 'Watching your game.'}</p></div>
          </div>
        )}
        <Fighter side={sides.bottom} config={cfg(sides.bottom)} view={view} abilities={config.abilities} />
      </aside>

      <div className="game-board">
        {showEval && <EvalBar value={view.evaluation} flipped={flipped} />}
        <div className="board-frame">
          <Board fen={view.fen} flipped={flipped} lastMove={lastMove} captured={!!last?.captured} arrow={view.hint} checkSquare={check} legal={myTurn ? legal : undefined} onMove={onMove} />
          <AbilityFeed match={match} />
          {view.status === 'paused' && <div className="paused" data-testid="paused"><h2>Paused</h2><Button kind="primary" onClick={() => match.resume()}>Resume</Button><Button onClick={restartGame}>Restart</Button><Button onClick={leave}>Leave match</Button></div>}
          {view.drawOffered && <div className="draw-offer" role="alertdialog" aria-label="Draw offer" data-testid="draw-offer"><strong>Your opponent offers a draw</strong><Button kind="primary" onClick={() => match.answerDraw(true)}>Accept</Button><Button onClick={() => match.answerDraw(false)}>Play on</Button></div>}
          {view.status === 'error' && <div className="paused"><h2>Engine problem</h2><p>{view.error}</p><Button kind="primary" onClick={() => match.retry()}>Restart engine</Button><Button onClick={leave}>Leave match</Button></div>}
        </div>
      </div>

      <aside className="game-right">
        <div className="opening">{opening ?? (view.thinking ? 'Opponent is thinking' : myTurn ? 'Your move' : ' ')}</div>
        <MoveList moves={view.moves} />
        <div className="game-buttons">
          <Button disabled={!config.hints || !myTurn} onClick={() => void match.requestHint()} title="Shortcut: H">Hint{view.hintsUsed ? ` (${view.hintsUsed})` : ''}</Button>
          <Button disabled={!view.canUndo} onClick={() => match.undo()} title="Shortcut: Z">Undo{config.undo === 'limited' ? ` (${view.undosLeft})` : ''}</Button>
          <Button onClick={() => setFlipped((x) => !x)} title="Shortcut: F">Flip board</Button>
          <Button onClick={() => setShowEval((x) => !x)}>{showEval ? 'Hide eval' : 'Show eval'}</Button>
          <Button disabled={view.status !== 'playing'} onClick={() => match.pause()} title="Shortcut: P">Pause</Button>
          <Button onClick={restartGame}>Restart</Button>
          <Button testId="offer-draw" disabled={view.status !== 'playing' || view.drawWait !== 0} onClick={() => void match.offerDraw()} title="The bot decides from the engine's evaluation">{view.drawWait === null ? 'Offering…' : view.drawWait > 0 ? `Draw (in ${view.drawWait})` : 'Offer draw'}</Button>
          <Button kind="danger" disabled={!live || !view.moves.length} testId="resign" onClick={() => ask({ title: 'Resign?', text: 'Your opponent will be given the win.', yes: 'Resign', danger: true, run: () => match.resign() })}>Resign</Button>
          <Button onClick={leave}>Leave</Button>
        </div>
      </aside>

      {view.result?.winner === human && <div className="confetti" aria-hidden="true">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 61) % 100}%`, animationDelay: `${(i * 137) % 1400}ms`, '--x': `${((i * 43) % 20) - 10}rem`, '--h': `${(i * 47) % 360}` } as React.CSSProperties} />)}</div>}
      {view.result && !closed && (
        <Modal className={`result ${title?.toLowerCase()}`} onClose={() => setClosed(true)}>
          <small>{view.result.reason}</small><h2 data-testid="result">{title}</h2>
          <p>{view.result.result} in {plural(Math.ceil(view.moves.length / 2), 'move')}</p>
          <div className="stack">
            {savedId && <Button kind="primary" onClick={() => go({ name: 'analysis', matchId: savedId })}>Analyse match</Button>}
            <Button onClick={restart}>Rematch</Button><Button onClick={() => go({ name: 'play' })}>Change opponent</Button><Button onClick={() => go({ name: 'menu' })}>Main menu</Button>
          </div>
        </Modal>
      )}
    </section>
  )
}
