import { useEffect, useMemo, useRef, useState } from 'react'
import { summarise } from '@shared/analysis'
import { nameOpening } from '@shared/openings'
import { MOVE_CLASSES, type MatchRecord } from '@shared/schema'
import { analyseGame, fromPgn, positionsOf, toPgn } from '../game/review'
import { api, errorText, useStore } from '../store'
import { audio } from '../game/audio'
import { Avatar } from '../ui/art'
import { Board, kingSquare } from '../ui/Board'
import { EloGraph, EvalGraph } from '../ui/Charts'
import { Button, Modal, Stage } from '../ui/controls'
import { EvalBar, MoveList } from '../ui/hud'
import { HistoryList } from './History'

function ImportPgn({ onClose }: { onClose: () => void }) {
  const { saveMatch, go, info, toast } = useStore()
  const [text, setText] = useState('')
  const load = async (pgn: string) => {
    try {
      const m = fromPgn(pgn, info?.version ?? 'unknown')
      await saveMatch(m); onClose(); go({ name: 'analysis', matchId: m.id })
    } catch (e) { toast(errorText(e), 'error') }
  }
  const file = async () => { try { const t = await api.library.importPgn(); if (t) await load(t) } catch (e) { toast(errorText(e), 'error') } }
  return (
    <Modal onClose={onClose}>
      <h2>Import a game</h2><textarea aria-label="PGN" rows={8} placeholder="Paste PGN here" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row end"><Button onClick={() => void file()}>Open file</Button><Button kind="primary" disabled={!text.trim()} onClick={() => void load(text)}>Import</Button></div>
    </Modal>
  )
}

export function AnalysisScreen({ matchId }: { matchId?: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId))
  const [importing, setImporting] = useState(false)
  if (match) return <Review key={match.id} match={match} />
  return (
    <Stage title="Analysis" subtitle="Choose a finished game or import one" actions={<Button kind="primary" onClick={() => setImporting(true)}>Import PGN</Button>}>
      <HistoryList />{importing && <ImportPgn onClose={() => setImporting(false)} />}
    </Stage>
  )
}

const LABEL: Record<string, string> = { best: 'Best moves', excellent: 'Excellent', good: 'Good', inaccuracy: 'Inaccuracies', mistake: 'Mistakes', blunder: 'Blunders' }

function Review({ match }: { match: MatchRecord }) {
  const { saveMatch, go, toast } = useStore()
  const [ply, setPly] = useState(match.moves.length)
  const [flipped, setFlipped] = useState(match.black.kind === 'human' && match.white.kind === 'bot')
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const cancel = useRef(false)
  const fens = useMemo(() => positionsOf(match), [match])
  const analysis = match.analysis
  const n = match.moves.length
  const blackFirst = fens[0].split(' ')[1] === 'b'

  const run = async () => {
    cancel.current = false
    setProgress(0)
    try {
      const a = await analyseGame(match, api.engine, (d, t) => setProgress(Math.round((d / t) * 100)), () => cancel.current)
      if (a) await saveMatch({ ...match, analysis: a })
    } catch (e) { toast(errorText(e), 'error') }
    if (!cancel.current) setProgress(null)
  }
  useEffect(() => () => { cancel.current = true; api.engine.stop('analysis') }, [])

  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setPly((p) => Math.min(n, p + 1)), 900)
    return () => clearInterval(t)
  }, [playing, n])
  useEffect(() => { if (ply === n) setPlaying(false) }, [ply, n])
  const move = match.moves[ply - 1]
  const shownBefore = useRef(ply)
  useEffect(() => {
    if (ply === shownBefore.current + 1 && move) audio.play(move.san.includes('x') ? 'capture' : 'move')
    shownBefore.current = ply
  }, [ply, move])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches?.('input,textarea')) return
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      else if (e.key === 'ArrowRight') setPly((p) => Math.min(n, p + 1))
      else if (e.key === 'Home') setPly(0)
      else if (e.key === 'End') setPly(n)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [n])

  const exportPgn = async () => { try { if (await api.library.exportPgn(`${match.white.name} vs ${match.black.name}`, toPgn(match))) toast('PGN exported.') } catch (e) { toast(errorText(e), 'error') } }
  const here = analysis?.[ply - 1]
  const next = analysis?.[ply]
  const winner = match.result === '1-0' ? match.white.name : match.result === '0-1' ? match.black.name : null
  const sides = analysis && (['w', 'b'] as const).map((c) => ({ c, name: c === 'w' ? match.white.name : match.black.name, s: summarise(analysis, c, blackFirst ? 'b' : 'w') }))
  const opening = useMemo(() => nameOpening(match.moves.map((m) => m.san)), [match])

  return (
    <Stage title={winner ? `${winner} won` : match.result === '*' ? 'Unfinished game' : 'Draw'} subtitle={`${match.white.name} vs ${match.black.name} · ${match.reason}${opening ? ` · ${opening}` : ''}`} className="review" onBack={() => go({ name: 'analysis' })}
      actions={<><Button onClick={() => void exportPgn()}>Export PGN</Button>{progress !== null ? <Button onClick={() => { cancel.current = true; api.engine.stop('analysis'); setProgress(null) }}>Cancel ({progress}%)</Button> : <Button kind="primary" testId="analyse" onClick={() => void run()}>{analysis ? 'Analyse again' : 'Analyse game'}</Button>}</>}>
      <div className="review-board">
        <div className="game-board"><EvalBar value={ply === 0 ? { cp: 0 } : (here?.evalAfter ?? null)} flipped={flipped} />
          <div className="board-frame"><Board fen={fens[ply]} flipped={flipped} lastMove={move ? { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) } : null} checkSquare={kingSquare(fens[ply])}
            arrow={next?.best && next.cls !== 'best' ? { from: next.best.slice(0, 2), to: next.best.slice(2, 4) } : null} /></div></div>
        <div className="replay">
          <Button kind="small" onClick={() => setPly(0)}>First</Button><Button kind="small" onClick={() => setPly(Math.max(0, ply - 1))}>Back</Button>
          <Button kind="small" onClick={() => { if (ply === n) setPly(0); setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</Button>
          <Button kind="small" onClick={() => setPly(Math.min(n, ply + 1))}>Next</Button><Button kind="small" onClick={() => setPly(n)}>Last</Button><Button kind="small" onClick={() => setFlipped(!flipped)}>Flip</Button>
        </div>
        <p className="verdict" data-testid="verdict">{here ? <><b className={`cls-${here.cls}`}>{move.san}: {here.cls}</b>{here.cls !== 'best' && here.bestSan ? ` — best was ${here.bestSan}` : ''}{here.missed ? ' (missed opportunity)' : ''}</> : analysis ? 'Starting position' : progress !== null ? 'Stockfish is reviewing every move…' : 'Run the analysis to grade every move.'}</p>
      </div>
      <div className="review-data">
        {sides && <table className="table compact" data-testid="summary"><thead><tr><th />{sides.map((x) => <th key={x.c}>{x.name}</th>)}</tr></thead><tbody>
          <tr className="accent"><td>Estimated accuracy</td>{sides.map((x) => <td key={x.c}>{x.s.accuracy === null ? '–' : `${x.s.accuracy.toFixed(1)}%`}</td>)}</tr>
          {MOVE_CLASSES.map((k) => <tr key={k}><td className={`cls-${k}`}>{LABEL[k]}</td>{sides.map((x) => <td key={x.c}>{x.s.counts[k]}</td>)}</tr>)}
          <tr><td>Missed opportunities</td>{sides.map((x) => <td key={x.c}>{x.s.missed}</td>)}</tr></tbody></table>}
        {!analysis && <div className="versus-row"><Avatar src={match.white.avatar} /><strong>{match.result}</strong><Avatar src={match.black.avatar} /></div>}
        {analysis && <EvalGraph match={match} analysis={analysis} ply={ply} onSelect={setPly} />}
        <EloGraph match={match} ply={ply} onSelect={setPly} />
      </div>
      <div className="review-moves">
        <MoveList marks moves={match.moves.map((m, i) => ({ san: m.san, cls: analysis?.[i]?.cls }))} current={ply} onSelect={setPly} />
        {match.activations.length > 0 && <div className="activations"><h4>Ability timeline</h4>{match.activations.map((a, i) => (
          <button key={i} className={a.ply <= ply ? 'past' : ''} onClick={() => setPly(Math.min(n, Math.max(0, a.ply)))}><span>{Math.ceil(a.ply / 2) || 1}.</span> {a.side === 'w' ? match.white.name : match.black.name}: {a.ruleName}{a.kind === 'expired' ? ' ended' : ''}<b>{a.unrestricted && a.kind === 'activated' ? 'MAX' : a.eloAfter !== a.eloBefore ? `${a.eloAfter > a.eloBefore ? '+' : ''}${a.eloAfter - a.eloBefore}` : ''}</b></button>))}</div>}
      </div>
    </Stage>
  )
}
