// Review class icons, drawn in code in the StockChess style: the hexagon of the logo, with a coloured
// rim on dark for routine moves and a solid fill for the moments that matter. Each class has its own
// symbol, so colour is never the only cue. Chess annotation marks (!!, !, ?!, ?, ??) are standard notation.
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

/** Filled hexagons: rare moves worth stopping at. */
const SOLID: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'mistake', 'miss', 'blunder'])

const HEX = 'M10 1.2L17.8 5.6V14.4L10 18.8L2.2 14.4V5.6Z'
const text = (t: string, size: number): ReactNode => <text x="10" y="10.6" textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight="800">{t}</text>
const line = (d: string): ReactNode => <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

const GLYPH: Record<MoveClass, ReactNode> = {
  brilliant: text('!!', 9.5),
  great: text('!', 11),
  // The rising evaluation line from the StockChess logo: the engine's own choice.
  best: line('M5.4 13.2L8.3 10.6L10.6 12L14.6 6.8'),
  excellent: line('M6.4 10.4L10 7.2L13.6 10.4M6.4 14L10 10.8L13.6 14'),
  good: line('M6.4 12.2L10 9L13.6 12.2'),
  // Lines of opening theory.
  book: line('M6.2 7.2H13.8M6.2 10.2H13.8M6.2 13.2H10.8'),
  inaccuracy: text('?!', 9.5),
  mistake: text('?', 11),
  // A chance that came and went.
  miss: <>{line('M14 10A4 4 0 1 1 10 6')}{line('M7.4 12.6L12.6 7.4')}</>,
  blunder: text('??', 9.5)
}

/** A class icon. Decorative unless `label` is given. `at` places it inside another SVG. */
export function ClassIcon({ cls, label, className = '', at }: { cls: MoveClass; label?: boolean; className?: string; at?: { x: number; y: number; size: number } }) {
  const place = at ? { x: at.x - at.size / 2, y: at.y - at.size / 2, width: at.size, height: at.size } : {}
  return (
    <svg className={`class-icon ci-${cls} ${SOLID.has(cls) ? 'solid' : ''} ${className}`} viewBox="0 0 20 20" {...place}
      role={label ? 'img' : undefined} aria-label={label ? CLASS_NAME[cls] : undefined} aria-hidden={label ? undefined : true}>
      <path className="hex" d={HEX} />
      <g className="glyph">{GLYPH[cls]}</g>
    </svg>
  )
}
