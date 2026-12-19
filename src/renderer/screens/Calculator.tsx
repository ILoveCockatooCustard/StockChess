import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Color, type PieceSymbol } from 'chess.js'
import { formatEval, winPercentFor } from '@shared/analysis'
import {
  castlingOptions, epOptions, outcome, parseFen, PIECE_LETTERS, placePiece, problems, shiftPiece, START_FEN, toFen,
  EMPTY_BOARD, type PieceLetter, type Setup
} from '@shared/position'
import { CALC_DEPTHS, calculate, numberLine, type CalcDepth, type CalcLine } from '../game/calculator'
import { audio } from '../game/audio'
import { api, errorText, useStore, type Screen } from '../store'
import { Board, kingSquare, type LegalTarget } from '../ui/Board'
import { Button, Choice, Select, Stage, Toggle } from '../ui/controls'
import { EvalBar } from '../ui/hud'
import { Piece } from '../ui/pieces'

const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
const pieceName = (p: PieceLetter) => `${p === p.toUpperCase() ? 'White' : 'Black'} ${NAMES[p.toLowerCase()]}`
const DEPTH_NAMES: Record<CalcDepth, string> = { quick: 'Quick', normal: 'Normal', deep: 'Deep' }
const LINE_COUNTS = [1, 2, 3, 5] as const
const OUTCOME_TEXT = {
  checkmate: (t: Color) => `Checkmate. ${t === 'w' ? 'Black' : 'White'} has won, so there is no move to find.`,
  stalemate: () => 'Stalemate. The side to move has no legal move, so the game is a draw.',
  insufficient: () => 'Neither side has enough material to checkmate, so the game is a draw.'
}

/** Kept while the game runs, so leaving the screen does not lose the position. */
let remembered: { setup: Setup; history: Setup[] } | null = null

export function CalculatorScreen({ fen, back }: { fen?: string; back?: Screen }) {
  const { go, toast } = useStore()
  const pieceTheme = useStore((s) => s.settings.pieceTheme)
  const customPieces = useStore((s) => s.settings.customPieces)
  const opened = fen ? parseFen(fen) : null
  const [setup, setSetup] = useState<Setup>(() => opened ?? remembered?.setup ?? parseFen(START_FEN)!)
  const [history, setHistory] = useState<Setup[]>(() => (opened ? [] : remembered?.history ?? []))
  const [mode, setMode] = useState<'setup' | 'play'>(opened ? 'play' : 'setup')
  const [tool, setTool] = useState<PieceLetter | ''>('P')
  const [flipped, setFlipped] = useState(opened?.turn === 'b')
  const [lines, setLines] = useState<number>(3)
  const [depth, setDepth] = useState<CalcDepth>('normal')
  const [auto, setAuto] = useState(false)
  const [result, setResult] = useState<{ fen: string; lines: CalcLine[] } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [fenText, setFenText] = useState('')
  const gen = useRef(0)

  const current = useMemo(() => toFen(setup), [setup])
  const issues = useMemo(() => problems(setup), [setup])
  const legal = issues.length === 0
  const over = legal ? outcome(current) : null
  useEffect(() => { setFenText(current) }, [current])
  useEffect(() => { remembered = { setup, history } }, [setup, history])

  // A new position makes any answer still on its way stale.
  const change = (next: Setup, keepHistory = false) => {
    gen.current++
    if (busy !== null) { api.engine.stop('analysis'); setBusy(null) }
    setResult(null)
    if (!keepHistory) setHistory([])
    setSetup(next)
  }
  useEffect(() => () => { gen.current++; api.engine.stop('analysis') }, [])
  const running = busy !== null
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setBusy((b) => (b === null ? null : b + 1)), 1000)
    return () => clearInterval(t)
  }, [running])

  const run = async (fenNow = current) => {
    const g = ++gen.current
    setBusy(0); setResult(null)
    try {
      const found = await calculate(api.engine, fenNow, lines, depth)
      if (g !== gen.current || !found) return
      setResult({ fen: fenNow, lines: found })
      audio.play('click')
    } catch (e) { if (g === gen.current) toast(errorText(e), 'error') } finally { if (g === gen.current) setBusy(null) }
  }
  const stop = () => { gen.current++; api.engine.stop('analysis'); setBusy(null) }

  const play = (from: string, to: string, promotion?: string) => {
    const c = new Chess(current)
    let mv
    try { mv = c.move({ from, to, promotion }) } catch { return }
    audio.play(mv.captured ? 'capture' : 'move')
    const next = parseFen(c.fen())!
    setHistory((h) => [...h, setup])
    change(next, true)
    if (auto && !outcome(toFen(next))) void run(toFen(next))
  }
  const undo = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setHistory((h) => h.slice(0, -1))
    change(prev, true)
  }
  const legalFrom = (from: string): LegalTarget[] => {
    try {
      return new Chess(current).moves({ square: from as never, verbose: true }).map((m) => ({ to: m.to, promotion: m.promotion, capture: !!m.captured }))
    } catch { return [] }
  }

  const edit = {
    onTap: (sq: string) => {
      const here = setup.board[(8 - Number(sq[1])) * 8 + 'abcdefgh'.indexOf(sq[0])]
      change({ ...setup, board: placePiece(setup.board, sq, here === tool ? '' : tool) })
    },
    onDrag: (from: string, to: string | null) => change({ ...setup, board: shiftPiece(setup.board, from, to) })
  }
  const loadFen = () => {
    const s = parseFen(fenText)
    if (!s) { toast('That is not a FEN. It needs the pieces, the side to move, castling and en passant.', 'error'); return }
    change(s)
  }

  const allowedCastling = castlingOptions(setup.board)
  const eps = epOptions(setup.board, setup.turn)
  const shown = result?.fen === current ? result.lines : null
  const best = shown?.[0]
  const turnName = setup.turn === 'w' ? 'White' : 'Black'
  const leave = () => go(back ?? { name: 'menu' })

  return (
    <Stage title="Move Calculator" subtitle="Set up any position and let Stockfish find the best move" className="review calculator" onBack={leave}>
      <div className="review-board">
        <div className="game-board"><EvalBar value={best?.eval ?? null} flipped={flipped} />
          <div className="board-frame"><Board fen={current} flipped={flipped} checkSquare={legal ? kingSquare(current) : null}
            edit={mode === 'setup' ? edit : undefined} legal={mode === 'play' && legal && !busy ? legalFrom : undefined} onMove={play}
            arrow={best ? { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4) } : null}
            arrows={shown?.slice(1).map((l) => ({ from: l.uci.slice(0, 2), to: l.uci.slice(2, 4) }))} /></div></div>
        <div className="replay">
          <Choice label="Board mode" value={mode} options={[['setup', 'Set up'], ['play', 'Play moves']]} onChange={(m) => { if (m === 'play' && !legal) { toast('Fix the position before playing moves.', 'error'); return } setMode(m) }} />
          <Button kind="small" onClick={undo} disabled={!history.length} testId="calc-undo">Undo</Button>
          <Button kind="small" onClick={() => setFlipped(!flipped)}>Flip</Button>
        </div>
      </div>
      <div className="review-data calc-side">
        {mode === 'setup' ? (
          <section className="calc-panel" aria-label="Set up the position">
            <h2>Position</h2>
            <div className="palette" role="radiogroup" aria-label="Piece to place">
              {PIECE_LETTERS.map((p) => (
                <button key={p} role="radio" aria-checked={tool === p} aria-label={pieceName(p)} data-testid={`tool-${p}`} className={tool === p ? 'on' : ''}
                  onClick={() => { audio.play('click'); setTool(p) }}><Piece type={p.toLowerCase() as PieceSymbol} color={p === p.toUpperCase() ? 'w' : 'b'} theme={pieceTheme} custom={customPieces} /></button>
              ))}
              <button role="radio" aria-checked={tool === ''} aria-label="Remove pieces" data-testid="tool-erase" className={`erase ${tool === '' ? 'on' : ''}`} onClick={() => { audio.play('click'); setTool('') }}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18" /></svg></button>
            </div>
            <small className="hint">Click a square to place the chosen piece, or click it again to remove it. Drag a piece to move it, or off the board to remove it.</small>
            <div className="calc-row"><span>To move</span><Choice label="Side to move" value={setup.turn} options={[['w', 'White'], ['b', 'Black']]} onChange={(t) => change({ ...setup, turn: t, ep: null })} /></div>
            <div className="calc-row"><span>Castling</span><div className="castling">
              {([['K', 'White O-O'], ['Q', 'White O-O-O'], ['k', 'Black O-O'], ['q', 'Black O-O-O']] as const).map(([c, label]) => (
                <label key={c} className={allowedCastling.includes(c) ? '' : 'off'}><Toggle label={label} disabled={!allowedCastling.includes(c)} value={allowedCastling.includes(c) && setup.castling.includes(c)}
                  onChange={(on) => change({ ...setup, castling: on ? setup.castling + c : setup.castling.replace(c, '') })} />{label}</label>
              ))}
            </div></div>
            {eps.length > 0 && <div className="calc-row"><span>En passant</span><Select label="En passant square" value={setup.ep && eps.includes(setup.ep) ? setup.ep : '-'}
              options={[['-', 'None'], ...eps.map((s) => [s, `On ${s}`] as const)]} onChange={(v) => change({ ...setup, ep: v === '-' ? null : v })} /></div>}
            <div className="row">
              <Button kind="small" onClick={() => change(parseFen(START_FEN)!)} testId="calc-start">Starting position</Button>
              <Button kind="small" onClick={() => change({ board: [...EMPTY_BOARD], turn: 'w', castling: '', ep: null })} testId="calc-clear">Clear board</Button>
            </div>
          </section>
        ) : <section className="calc-panel"><h2>Play moves</h2><small className="hint">Move pieces as in a game to explore a line. Undo takes moves back.</small>
          <div className="calc-row"><span>Calculate after every move</span><Toggle label="Calculate after every move" value={auto} onChange={setAuto} /></div></section>}

        <section className="calc-panel">
          <label className="fen"><span>FEN</span><input type="text" aria-label="FEN" data-testid="fen-input" spellCheck={false} value={fenText} onChange={(e) => setFenText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') loadFen() }} /></label>
          <div className="row"><Button kind="small" onClick={loadFen} disabled={fenText.trim() === current} testId="fen-load">Load FEN</Button><small className="hint">Select the text to copy it.</small></div>
        </section>

        {!legal && <ul className="calc-problems" role="alert" data-testid="calc-problems">{issues.map((p) => <li key={p}>{p}</li>)}</ul>}
        {over && <p className="calc-outcome" data-testid="calc-outcome">{OUTCOME_TEXT[over](setup.turn)}</p>}
      </div>

      <div className="review-data calc-answer">
        <section className="calc-panel">
          <h2>Calculate</h2>
          <div className="calc-row"><span>Lines</span><Choice label="Number of lines" value={lines} options={LINE_COUNTS.map((n) => [n, String(n)] as const)} onChange={(n) => { setLines(n); setResult(null) }} /></div>
          <div className="calc-row"><span>Depth</span><Choice label="Search depth" value={depth} options={(Object.keys(CALC_DEPTHS) as CalcDepth[]).map((d) => [d, `${DEPTH_NAMES[d]} (${CALC_DEPTHS[d].depth})`] as const)} onChange={(d) => { setDepth(d); setResult(null) }} /></div>
          {busy !== null
            ? <Button onClick={stop} testId="calc-stop">Stop ({busy} s)</Button>
            : <Button kind="primary" onClick={() => void run()} disabled={!legal || !!over} testId="calculate">{`Find the best move for ${turnName}`}</Button>}
        </section>

        {shown && (
          <section className="calc-panel calc-results" aria-live="polite">
            <h2>Best moves for {result && result.fen.split(' ')[1] === 'w' ? 'White' : 'Black'}</h2>
            <ol>{shown.map((l) => (
              <li key={l.uci} className={l.rank === 1 ? 'best' : ''} data-testid="calc-line" data-uci={l.uci}>
                <div className="calc-move"><b>{l.san}</b><span className="calc-eval">{formatEval(l.eval)}</span>
                  <small>{Math.round(winPercentFor(l.eval, setup.turn))}% for {turnName}</small>
                  {mode === 'play' && <Button kind="small" onClick={() => play(l.uci.slice(0, 2), l.uci.slice(2, 4), l.uci[4])}>Play</Button>}</div>
                <small className="calc-pv">{numberLine(result!.fen, l.line)}</small>
              </li>
            ))}</ol>
            <small className="hint">Evaluations are from White's view: + favours White. Depth {shown[0].depth}.</small>
          </section>
        )}
      </div>
    </Stage>
  )
}
