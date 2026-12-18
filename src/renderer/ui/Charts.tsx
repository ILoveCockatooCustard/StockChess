// Match graphs. Both share the same horizontal axis (half-moves) and the replay cursor.
import { useState, type PointerEvent } from 'react'
import { formatEval, winPercent } from '@shared/analysis'
import { ELO_MAX, type MatchRecord, type MoveAnalysis } from '@shared/schema'
import { CLASS_NAME, ClassIcon } from './marks'

const W = 600
const H = 120
const PAD = { l: 34, r: 8, t: 8, b: 16 }
const x = (ply: number, n: number) => PAD.l + (ply / Math.max(1, n)) * (W - PAD.l - PAD.r)

function useHover(n: number, onSelect: (ply: number) => void) {
  const [hover, setHover] = useState<number | null>(null)
  const ply = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - b.left) / b.width) * W
    return Math.max(0, Math.min(n, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * n)))
  }
  return { hover, bind: { onPointerMove: (e: PointerEvent<SVGSVGElement>) => setHover(ply(e)), onPointerLeave: () => setHover(null), onClick: (e: React.MouseEvent<SVGSVGElement>) => onSelect(ply(e as unknown as PointerEvent<SVGSVGElement>)) } }
}
const Cursor = ({ ply, n, soft }: { ply: number; n: number; soft?: boolean }) => <line className={`cursor ${soft ? 'soft' : ''}`} x1={x(ply, n)} x2={x(ply, n)} y1={PAD.t} y2={H - PAD.b} />
const moveLabel = (m: MatchRecord, ply: number) => (ply === 0 ? 'Start' : `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${m.moves[ply - 1]?.san ?? ''}`)
/** Marked on the graph: the rare classes, good and bad. */
const MARKED = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'])

export function EvalGraph({ match, analysis, ply, onSelect }: { match: MatchRecord; analysis: MoveAnalysis[]; ply: number; onSelect: (p: number) => void }) {
  const n = analysis.length
  const { hover, bind } = useHover(n, onSelect)
  const y = (w: number) => PAD.t + (1 - w / 100) * (H - PAD.t - PAD.b)
  const pts = [50, ...analysis.map((a) => winPercent(a.evalAfter))]
  const line = pts.map((w, i) => `${x(i, n)},${y(w)}`).join(' ')
  const shown = hover ?? ply
  const a = analysis[shown - 1]
  return (
    <figure className="chart">
      <figcaption>Evaluation <span>{moveLabel(match, shown)} · {a ? formatEval(a.evalAfter) : '0.0'}{a ? ` · ${CLASS_NAME[a.cls]}` : ''}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evaluation after every move, White’s expected score" {...bind}>
        {[0, 50, 100].map((v) => <g key={v}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} /><text x={PAD.l - 5} y={y(v) + 3} textAnchor="end">{v}%</text></g>)}
        <polygon className="eval-area" points={`${x(0, n)},${y(50)} ${line} ${x(n, n)},${y(50)}`} />
        <polyline className="eval-line" points={line} />
        {analysis.map((m, i) => MARKED.has(m.cls) && <ClassIcon key={i} cls={m.cls} at={{ x: x(i + 1, n), y: y(pts[i + 1]), size: 13 }} />)}
        <Cursor ply={ply} n={n} />{hover !== null && <Cursor ply={hover} n={n} soft />}
      </svg>
    </figure>
  )
}

export function EloGraph({ match, ply, onSelect }: { match: MatchRecord; ply: number; onSelect: (p: number) => void }) {
  const n = match.moves.length
  const { hover, bind } = useHover(n, onSelect)
  const series = ([['whiteElo', match.white], ['blackElo', match.black]] as const)
    .filter(([k]) => match.moves.some((m) => m[k] !== undefined))
    .map(([k, p]) => ({ k, name: p.name, v: [p.startElo ?? match.moves[0][k] ?? 0, ...match.moves.map((m) => m[k] ?? 0)] }))
  if (!series.length) return null
  const all = series.flatMap((s) => s.v)
  const lo = Math.floor((Math.min(...all) - 50) / 100) * 100; const hi = Math.ceil((Math.max(...all) + 50) / 100) * 100
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const shown = hover ?? ply
  return (
    <figure className="chart">
      <figcaption>Elo progression <span>{moveLabel(match, shown)}</span>
        {series.map((s) => <span key={s.k} className="key"><i className={s.k} />{series.length > 1 && (s.k === 'whiteElo' ? 'White: ' : 'Black: ')}{s.name} {s.v[shown] >= ELO_MAX ? 'MAX' : s.v[shown]}</span>)}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bot Elo after every move" {...bind}>
        {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} /><text x={PAD.l - 5} y={y(v) + 3} textAnchor="end">{v}</text></g>)}
        {series.map((s) => <path key={s.k} className={`elo-line ${s.k}`} d={s.v.map((v, i) => (i ? `H${x(i, n)}V${y(v)}` : `M${x(0, n)} ${y(v)}`)).join('')} />)}
        <Cursor ply={ply} n={n} />{hover !== null && <Cursor ply={hover} n={n} soft />}
      </svg>
    </figure>
  )
}
