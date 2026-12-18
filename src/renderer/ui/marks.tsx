// Review class icons, drawn in code. Each class has its own symbol, so colour is never the only cue.
import type { ReactNode } from 'react'
import type { MoveClass } from '@shared/schema'

export const CLASS_NAME: Record<MoveClass, string> = {
  brilliant: 'Brilliant', great: 'Great move', best: 'Best move', excellent: 'Excellent', good: 'Good',
  book: 'Book move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'
}

export const CLASS_PLURAL: Record<MoveClass, string> = {
  brilliant: 'Brilliant', great: 'Great', best: 'Best', excellent: 'Excellent', good: 'Good',
  book: 'Book', inaccuracy: 'Inaccuracies', mistake: 'Mistakes', miss: 'Misses', blunder: 'Blunders'
}

/** Short text marks for the move list and PGN-style notation. */
export const CLASS_MARK: Record<MoveClass, string> = {
  brilliant: '!!', great: '!', best: '★', excellent: '', good: '', book: '', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'
}

const text = (t: string, size = 11): ReactNode => <text x="10" y="10.5" textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight="800">{t}</text>

const GLYPH: Record<MoveClass, ReactNode> = {
  brilliant: text('!!', 10.5),
  great: text('!', 12),
  best: <path d="M10 3.6l1.95 4.1 4.45.55-3.27 3.1.83 4.43L10 13.6l-3.96 2.18.83-4.43L3.6 8.25l4.45-.55z" />,
  excellent: <path d="M5.2 9.2h2.3v6.6H5.2zM8.6 9.2l2.6-4.7c.9-.2 1.8.6 1.6 1.6l-.5 2.4h2.6c.9 0 1.5.8 1.3 1.6l-1 4.4c-.2.7-.8 1.2-1.5 1.2H8.6z" />,
  good: <path d="M5 10.4l3.2 3.2L15 6.8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />,
  book: <path d="M4.5 5.6c2-.6 3.9-.4 5.5.8v9c-1.6-1.1-3.5-1.3-5.5-.7zM15.5 5.6c-2-.6-3.9-.4-5.5.8v9c1.6-1.1 3.5-1.3 5.5-.7z" />,
  inaccuracy: text('?!', 10.5),
  mistake: text('?', 12),
  miss: <path d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />,
  blunder: text('??', 10.5)
}

/** A round class icon. Decorative unless `label` is given. `at` places it inside another SVG. */
export function ClassIcon({ cls, label, className = '', at }: { cls: MoveClass; label?: boolean; className?: string; at?: { x: number; y: number; size: number } }) {
  const place = at ? { x: at.x - at.size / 2, y: at.y - at.size / 2, width: at.size, height: at.size } : {}
  return (
    <svg className={`class-icon ci-${cls} ${className}`} viewBox="0 0 20 20" {...place} role={label ? 'img' : undefined} aria-label={label ? CLASS_NAME[cls] : undefined} aria-hidden={label ? undefined : true}>
      <circle cx="10" cy="10" r="9.4" />
      <g className="glyph">{GLYPH[cls]}</g>
    </svg>
  )
}
