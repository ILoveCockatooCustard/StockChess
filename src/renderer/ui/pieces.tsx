// Original StockChess piece artwork, drawn as vector paths on a 100x100 grid.
// Shared by the board, the logo, avatars and the animated backdrop.
import { memo } from 'react'
import type { Color, PieceSymbol } from 'chess.js'
import type { Settings } from '@shared/schema'

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`
const BASE = 'M27 78H73Q78 78 78 83V88H22V83Q22 78 27 78Z'

export const PIECE_PATHS: Record<PieceSymbol, string[]> = {
  p: ['M41 44H59C58 58 64 67 70 76H30C36 67 42 58 41 44Z', circle(50, 31, 14), BASE],
  r: ['M27 17H38V25H45V17H55V25H62V17H73V36L65 42V67L71 76H29L35 67V42L27 36Z', BASE],
  n: ['M33 76C33 60 47 56 48 44C41 49 35 53 28 51C22 49 21 42 25 38L37 24L39 10L50 19C69 21 78 40 73 61L71 76Z', BASE],
  b: ['M42 60H58C58 68 64 72 68 76H32C36 72 42 68 42 60Z', 'M50 18C67 30 69 44 58 54H42C31 44 33 30 50 18Z', 'M37 54H63V60H37Z', circle(50, 13, 5), BASE],
  q: ['M33 60H67L70 76H30Z', 'M23 27L36 45L38 20L50 41L62 20L64 45L77 27L68 59H32Z', circle(23, 23, 5), circle(38, 15, 5), circle(62, 15, 5), circle(77, 23, 5), BASE],
  k: ['M36 63H64L70 76H30Z', 'M50 31C60 25 79 31 75 46C73 54 67 57 64 62H36C33 57 27 54 25 46C21 31 40 25 50 31Z', 'M46 5H54V12H61V19H54V28H46V19H39V12H46Z', BASE]
}
const DETAIL: Partial<Record<PieceSymbol, string>> = {
  n: circle(46, 31, 2.6), b: 'M52 27L60 37', r: 'M36 45H64', k: 'M34 46C40 42 46 44 50 50C54 44 60 42 66 46', q: 'M34 53H66'
}
const GEOMETRIC: Record<PieceSymbol, string[]> = {
  p: [circle(50, 56, 17)],
  r: ['M27 27H73V79H27Z'],
  n: ['M30 22H56L76 46V79H48V54H30Z'],
  b: ['M50 14L72 79H28Z'],
  q: ['M50 12L61 36L87 38L67 55L74 81L50 67L26 81L33 55L13 38L39 36Z'],
  k: ['M40 14H60V36H82V56H60V84H40V56H18V36H40Z']
}

interface Ink { fill: string; line: string; detail: string }
const THEMES: Record<Settings['pieceTheme'], Record<Color, Ink>> = {
  ivory: { w: { fill: '#f4efe2', line: '#3a362c', detail: '#8f8672' }, b: { fill: '#2b2f31', line: '#0a0c0c', detail: '#8d979a' } },
  emerald: { w: { fill: '#e9fff5', line: '#14624a', detail: '#2cb98a' }, b: { fill: '#0d4434', line: '#03170f', detail: '#35d39c' } },
  ember: { w: { fill: '#ffe9c4', line: '#7a3d10', detail: '#d07a2d' }, b: { fill: '#5a1b16', line: '#1d0604', detail: '#ff8a4c' } },
  geometric: { w: { fill: '#f2f5f4', line: '#26302d', detail: '#f2f5f4' }, b: { fill: '#20282a', line: '#9fb3ad', detail: '#20282a' } }
}

export const Piece = memo(function Piece({ type, color, theme = 'ivory' }: { type: PieceSymbol; color: Color; theme?: Settings['pieceTheme'] }) {
  const ink = THEMES[theme][color]
  const paths = theme === 'geometric' ? GEOMETRIC[type] : PIECE_PATHS[type]
  const detail = theme === 'geometric' ? undefined : DETAIL[type]
  return (
    <svg viewBox="0 0 100 100" className="piece-svg" aria-hidden="true">
      <g fill={ink.fill} stroke={ink.line} strokeWidth={3} strokeLinejoin="round">
        {paths.map((d) => <path key={d} d={d} />)}
      </g>
      {detail && <path d={detail} fill={type === 'n' ? ink.detail : 'none'} stroke={type === 'n' ? 'none' : ink.detail} strokeWidth={3} strokeLinecap="round" />}
    </svg>
  )
})
