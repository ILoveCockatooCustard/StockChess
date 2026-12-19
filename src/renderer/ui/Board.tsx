import { memo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import type { MoveClass } from '@shared/schema'
import { useStore } from '../store'
import { ClassIcon } from './marks'
import { Piece } from './pieces'

interface Tracked { id: number; sq: string; type: PieceSymbol; color: Color }
let nextId = 1
const read = (fen: string): Omit<Tracked, 'id'>[] =>
  // Unchecked: the move calculator shows positions while they are being set up.
  new Chess(fen, { skipValidation: true }).board().flat().filter((p) => p !== null).map((p) => ({ sq: p.square, type: p.type, color: p.color }))

/** Keep piece identity between positions so React can animate real movement. */
function track(prev: Tracked[], fen: string): Tracked[] {
  const free = [...prev]
  const take = (f: (p: Tracked) => boolean) => { const i = free.findIndex(f); return i < 0 ? null : free.splice(i, 1)[0] }
  const now = read(fen)
  const out: (Tracked | null)[] = now.map((n) => take((p) => p.sq === n.sq && p.type === n.type && p.color === n.color))
  now.forEach((n, i) => {
    if (out[i]) return
    const moved = take((p) => p.color === n.color && p.type === n.type) ?? take((p) => p.color === n.color && p.type === 'p' && n.type !== 'k')
    out[i] = { ...n, id: moved?.id ?? nextId++ }
  })
  return (out as Tracked[]).sort((a, b) => a.id - b.id)
}

export interface LegalTarget { to: string; promotion?: string; capture: boolean }
interface Props {
  fen: string
  flipped?: boolean
  lastMove?: { from: string; to: string } | null
  /** The last move took a piece: shows a burst on its target square. */
  captured?: boolean
  arrow?: { from: string; to: string } | null
  /** A review class icon on the corner of a square. */
  badge?: { square: string; cls: MoveClass } | null
  checkSquare?: string | null
  /** Omit for a read-only board. */
  legal?: (from: string) => LegalTarget[]
  onMove?: (from: string, to: string, promotion?: string) => void
  /** Set-up mode, instead of `legal`: tap a square, or drag a piece to another square or off the board. */
  edit?: { onTap: (sq: string) => void; onDrag: (from: string, to: string | null) => void }
  /** Extra arrows, drawn fainter than `arrow`. */
  arrows?: { from: string; to: string }[]
}

export const Board = memo(function Board({ fen, flipped = false, lastMove, captured, arrow, arrows, badge, checkSquare, legal, onMove, edit }: Props) {
  const pieceTheme = useStore((s) => s.settings.pieceTheme)
  const customPieces = useStore((s) => s.settings.customPieces)
  const boardTheme = useStore((s) => s.settings.boardTheme)
  const customBoard = useStore((s) => s.settings.customBoard)
  const ref = useRef<HTMLDivElement>(null)
  const [tracked, setTracked] = useState(() => ({ fen, pieces: track([], fen) }))
  const [selected, setSelected] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; moved: boolean } | null>(null)
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null)
  if (tracked.fen !== fen) {
    setTracked({ fen, pieces: track(tracked.pieces, fen) })
    setSelected(null); setDrag(null); setPromo(null)
  }

  const xy = (sq: string): [number, number] => {
    const f = sq.charCodeAt(0) - 97; const r = 8 - Number(sq[1])
    return flipped ? [7 - f, 7 - r] : [f, r]
  }
  const locate = (e: PointerEvent): { sq: string | null; x: number; y: number } => {
    const b = ref.current!.getBoundingClientRect()
    const x = ((e.clientX - b.left) / b.width) * 8; const y = ((e.clientY - b.top) / b.height) * 8
    if (x < 0 || y < 0 || x >= 8 || y >= 8) return { sq: null, x, y }
    const f = flipped ? 7 - Math.floor(x) : Math.floor(x); const r = flipped ? Math.floor(y) + 1 : 8 - Math.floor(y)
    return { sq: `${String.fromCharCode(97 + f)}${r}`, x, y }
  }
  const targets = selected && legal ? legal(selected) : []
  const attempt = (from: string, to: string): boolean => {
    const options = legal?.(from).filter((t) => t.to === to) ?? []
    if (!options.length) return false
    setSelected(null)
    if (options.some((o) => o.promotion)) setPromo({ from, to }); else onMove?.(from, to)
    return true
  }
  const down = (e: PointerEvent) => {
    if (edit && e.button === 0) {
      const { sq, x, y } = locate(e)
      if (!sq) return
      if (tracked.pieces.some((p) => p.sq === sq)) { setDrag({ from: sq, x, y, moved: false }); ref.current!.setPointerCapture(e.pointerId) } else edit.onTap(sq)
      return
    }
    if (!legal || e.button !== 0 || promo) return
    const { sq, x, y } = locate(e)
    if (!sq) return
    if (selected && sq !== selected && attempt(selected, sq)) return
    if (legal(sq).length) {
      setSelected(sq); setDrag({ from: sq, x, y, moved: false })
      ref.current!.setPointerCapture(e.pointerId)
    } else setSelected(null)
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const { sq, x, y } = locate(e)
    setDrag({ ...drag, x, y, moved: drag.moved || sq !== drag.from })
  }
  const up = (e: PointerEvent) => {
    if (!drag) return
    const { sq } = locate(e)
    setDrag(null)
    if (edit) {
      if (!drag.moved) edit.onTap(drag.from)
      else if (sq !== drag.from) edit.onDrag(drag.from, sq)
      return
    }
    if (drag.moved && sq && sq !== drag.from) attempt(drag.from, sq)
  }

  const turn = fen.split(' ')[1] as Color
  const at = (sq: string) => { const [x, y] = xy(sq); return { transform: `translate(${x * 100}%, ${y * 100}%)` } }
  const files = flipped ? 'hgfedcba' : 'abcdefgh'; const ranks = flipped ? '12345678' : '87654321'

  return (
    <div className={`board board-${boardTheme} ${legal || edit ? 'interactive' : ''} ${edit ? 'editing' : ''}`} ref={ref} data-testid="board" data-fen={fen}
      style={boardTheme === 'custom' ? { '--l': customBoard.light, '--d': customBoard.dark } as CSSProperties : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
      <div className="squares" />
      {lastMove && [lastMove.from, lastMove.to].map((s) => <div key={s} className="cell last" style={at(s)} />)}
      {checkSquare && <div className="cell check" style={at(checkSquare)} />}
      {selected && <div className="cell selected" style={at(selected)} />}
      {[...new Map(targets.map((t) => [t.to, t])).values()].map((t) => <div key={t.to} className={`cell target ${t.capture ? 'capture' : ''}`} style={at(t.to)} />)}
      {tracked.pieces.map((p) => {
        const dragging = drag?.from === p.sq && drag.moved
        return (
          <div key={p.id} className={`cell piece ${dragging ? 'dragging' : ''}`} data-square={p.sq} data-piece={p.color + p.type}
            style={dragging ? { transform: `translate(${(drag.x - 0.5) * 100}%, ${(drag.y - 0.5) * 100}%)` } : at(p.sq)}>
            <Piece type={p.type} color={p.color} theme={pieceTheme} custom={customPieces} />
          </div>
        )
      })}
      {captured && lastMove && <div key={fen} className="cell burst" style={at(lastMove.to)} aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--a': `${i * 36}deg` } as CSSProperties} />)}</div>}
      {badge && <div key={`badge-${fen}`} className="cell badge" style={at(badge.square)} data-testid="class-badge" data-cls={badge.cls}><ClassIcon cls={badge.cls} label /></div>}
      {arrows?.map((a, i) => <Arrow key={`${a.from}${a.to}${i}`} from={xy(a.from)} to={xy(a.to)} faint />)}
      {arrow && <Arrow from={xy(arrow.from)} to={xy(arrow.to)} />}
      <div className="files" aria-hidden="true">{[...files].map((f) => <span key={f}>{f}</span>)}</div>
      <div className="ranks" aria-hidden="true">{[...ranks].map((r) => <span key={r}>{r}</span>)}</div>
      {promo && (
        <div className="promotion" onPointerDown={(e) => e.stopPropagation()} onClick={() => setPromo(null)}>
          <div>{(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((t) => (
            <button key={t} aria-label={`Promote to ${t}`} data-testid={`promote-${t}`} onClick={(e) => { e.stopPropagation(); setPromo(null); onMove?.(promo.from, promo.to, t) }}><Piece type={t} color={turn} theme={pieceTheme} custom={customPieces} /></button>
          ))}</div>
        </div>
      )}
    </div>
  )
})

function Arrow({ from, to, faint }: { from: [number, number]; to: [number, number]; faint?: boolean }) {
  const [x1, y1, x2, y2] = [from[0] + 0.5, from[1] + 0.5, to[0] + 0.5, to[1] + 0.5]
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len]
  const [ex, ey] = [x2 - ux * 0.35, y2 - uy * 0.35]
  return (
    <svg className={`arrow ${faint ? 'faint' : ''}`} viewBox="0 0 8 8" aria-hidden="true">
      <line x1={x1 + ux * 0.2} y1={y1 + uy * 0.2} x2={ex} y2={ey} />
      <polygon points={`${x2 - ux * 0.05},${y2 - uy * 0.05} ${ex - uy * 0.22},${ey + ux * 0.22} ${ex + uy * 0.22},${ey - ux * 0.22}`} />
    </svg>
  )
}

export function kingSquare(fen: string): Square | null {
  const c = new Chess(fen)
  return c.inCheck() ? (c.findPiece({ type: 'k', color: c.turn() })[0] ?? null) : null
}
