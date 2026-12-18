// Logo and built-in avatars. All artwork is original and drawn in code.
import { memo, type ReactNode } from 'react'
import { PIECE_PATHS } from './pieces'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lg-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#56f0b4" /><stop offset="1" stopColor="#0b7a55" /></linearGradient>
        <linearGradient id="lg-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2421" /><stop offset="1" stopColor="#0a0e0d" /></linearGradient>
      </defs>
      <path d="M50 3L91 26V74L50 97L9 74V26Z" fill="url(#lg-b)" stroke="url(#lg-a)" strokeWidth="4" strokeLinejoin="round" />
      <g transform="translate(17 14) scale(.68)" fill="url(#lg-a)">{PIECE_PATHS.n.map((d) => <path key={d} d={d} />)}</g>
      <path d="M22 70L36 60L46 66L61 47L68 53L81 33" fill="none" stroke="#eafff6" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const eyes = (y: number, gap = 12, color = '#fff', r = 4) => <>{[50 - gap, 50 + gap].map((x) => <g key={x}><circle cx={x} cy={y} r={r} fill={color} /><circle cx={x} cy={y + 0.8} r={r * 0.45} fill="#0a0d0c" /></g>)}</>

const AVATARS: Record<string, { bg: [string, string]; art: ReactNode }> = {
  // A fictional villainous chess king: crown, monocle, curled moustache.
  rozman: { bg: ['#5d1038', '#19050f'], art: <>
    <path d="M28 34L33 14L43 27L50 10L57 27L67 14L72 34Z" fill="#f2b632" stroke="#7a5108" strokeWidth="2" />
    <path d="M29 36H71V58Q71 80 50 84Q29 80 29 58Z" fill="#b9d6a8" /><path d="M31 44L45 49M69 44L55 49" stroke="#1c120a" strokeWidth="4" strokeLinecap="round" />
    {eyes(54, 11)}<circle cx="61" cy="54" r="9" fill="none" stroke="#f2b632" strokeWidth="2.5" /><path d="M70 56Q76 70 70 82" stroke="#f2b632" strokeWidth="1.5" fill="none" />
    <path d="M50 66Q38 60 30 68Q24 74 22 64Q26 78 38 74Q46 72 50 68Q54 72 62 74Q74 78 78 64Q76 74 70 68Q62 60 50 66Z" fill="#1c120a" /><path d="M43 77Q50 81 57 77" stroke="#5b2c20" strokeWidth="2" fill="none" /></> },
  berserker: { bg: ['#7a1d12', '#1f0603'], art: <>
    <path d="M30 40Q8 36 12 12Q20 28 36 28M70 40Q92 36 88 12Q80 28 64 28" fill="#e8dcc0" /><path d="M26 48Q26 20 50 20Q74 20 74 48L70 56H30Z" fill="#8c969b" /><path d="M46 20H54V66L50 72L46 66Z" fill="#c9d1d4" />
    <path d="M30 56H70V70Q62 92 50 94Q38 92 30 70Z" fill="#c8491f" /><circle cx="38" cy="52" r="5" fill="#ffd23f" /><circle cx="62" cy="52" r="5" fill="#ffd23f" /></> },
  coward: { bg: ['#31507a', '#0a1322'], art: <>
    <circle cx="50" cy="42" r="23" fill="#e9eef5" /><path d="M36 60H64L74 88H26Z" fill="#cfd8e4" />{eyes(40, 10, '#fff', 8)}<path d="M33 27L43 31M67 27L57 31" stroke="#47566b" strokeWidth="3" strokeLinecap="round" /><path d="M40 55Q44 51 48 55T56 55T62 55" fill="none" stroke="#47566b" strokeWidth="2.5" /><path d="M77 26Q84 36 77 40Q70 36 77 26Z" fill="#7cc7ff" /></> },
  dragon: { bg: ['#0e5a43', '#03130d'], art: <>
    <path d="M22 62Q18 34 42 26L34 8L52 22L60 6L64 26Q86 38 82 60Q80 74 62 78L50 90L40 78Q26 76 22 62Z" fill="#2bb685" /><path d="M38 46L54 52L40 56Z" fill="#ffe45c" /><path d="M78 46L62 52L76 56Z" fill="#ffe45c" /><path d="M46 46V58M70 46V58" stroke="#0a0d0c" strokeWidth="2.5" /><path d="M40 70L46 64L52 70L58 64L64 70L70 64" fill="none" stroke="#eafff6" strokeWidth="3" strokeLinejoin="round" /></> },
  mirror: { bg: ['#5b6a86', '#12161f'], art: <>
    <path d="M50 10L80 30V68L50 90L20 68V30Z" fill="#dfe9f7" stroke="#8fa3c2" strokeWidth="4" /><path d="M50 10V90L20 68V30Z" fill="#9db3d3" /><path d="M50 24L40 46L56 56L46 78" fill="none" stroke="#4d5f7d" strokeWidth="3" /><path d="M60 30L72 38" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></> },
  stockfish: { bg: ['#0c4c63', '#031219'], art: <>
    <path d="M14 52Q34 24 64 34Q76 40 80 50L94 34V70L80 56Q74 70 58 72Q32 76 14 52Z" fill="#4fd8c6" /><path d="M40 33L50 16L58 33Z" fill="#2ba595" /><circle cx="32" cy="48" r="5" fill="#fff" /><circle cx="32" cy="48" r="2.4" fill="#062028" /><path d="M46 42Q54 52 46 62M58 42Q66 52 58 62" fill="none" stroke="#1d7d72" strokeWidth="3" /></> },
  robot: { bg: ['#37443f', '#0c110f'], art: <>
    <path d="M50 12V24" stroke="#9fb3ab" strokeWidth="4" /><circle cx="50" cy="11" r="5" fill="#35d39c" /><rect x="22" y="24" width="56" height="46" rx="12" fill="#9fb3ab" /><rect x="30" y="34" width="40" height="18" rx="9" fill="#0d1513" /><circle cx="41" cy="43" r="5" fill="#35d39c" /><circle cx="59" cy="43" r="5" fill="#35d39c" /><path d="M38 61H62" stroke="#44534d" strokeWidth="4" strokeLinecap="round" /><path d="M32 76H68L74 92H26Z" fill="#6d8079" /></> },
  owl: { bg: ['#6b4a1f', '#1a1005'], art: <>
    <path d="M24 20L38 28H62L76 20V60Q76 88 50 90Q24 88 24 60Z" fill="#b98548" /><circle cx="38" cy="44" r="14" fill="#f7ead2" /><circle cx="62" cy="44" r="14" fill="#f7ead2" /><circle cx="38" cy="44" r="6" fill="#1c130a" /><circle cx="62" cy="44" r="6" fill="#1c130a" /><path d="M45 54H55L50 64Z" fill="#f2a93b" /><path d="M36 72Q43 78 50 72Q57 78 64 72" fill="none" stroke="#7c5426" strokeWidth="3" /></> },
  knight: { bg: ['#3c4b46', '#0d1210'], art: <g transform="translate(8 8) scale(.84)" fill="#d8e4df">{PIECE_PATHS.n.map((d) => <path key={d} d={d} />)}<circle cx="46" cy="31" r="3" fill="#1a211f" /></g> },
  queen: { bg: ['#5a2a7a', '#15061f'], art: <g transform="translate(8 8) scale(.84)" fill="#f0c75e">{PIECE_PATHS.q.map((d) => <path key={d} d={d} />)}</g> },
  skull: { bg: ['#2c2f3a', '#08090d'], art: <>
    <path d="M22 46Q22 16 50 16Q78 16 78 46Q78 60 68 66V80H32V66Q22 60 22 46Z" fill="#e6e3da" /><circle cx="38" cy="47" r="9" fill="#14151b" /><circle cx="62" cy="47" r="9" fill="#14151b" /><circle cx="38" cy="47" r="3" fill="#ff4d4d" /><circle cx="62" cy="47" r="3" fill="#ff4d4d" /><path d="M50 56L45 65H55ZM42 70V80M50 70V80M58 70V80" stroke="#14151b" strokeWidth="2.5" /></> },
  fox: { bg: ['#8a3f12', '#200d02'], art: <>
    <path d="M18 16L40 32H60L82 16L78 52L50 86L22 52Z" fill="#f08a35" /><path d="M22 52L42 54L50 86ZM78 52L58 54L50 86Z" fill="#fff3e2" />{eyes(48, 13, '#fff', 5)}<circle cx="50" cy="80" r="5" fill="#22130a" /></> },
  sage: { bg: ['#1f4b54', '#051316'], art: <>
    <path d="M30 40Q30 16 50 16Q70 16 70 40Z" fill="#dfe6e6" /><rect x="30" y="34" width="40" height="26" rx="8" fill="#e8c7a3" />{eyes(45, 9, '#fff', 4)}<path d="M30 39H46M54 39H70" stroke="#dfe6e6" strokeWidth="4" strokeLinecap="round" /><path d="M28 54Q50 64 72 54Q70 84 50 94Q30 84 28 54Z" fill="#f4f7f7" /></> },
  star: { bg: ['#8a6a0c', '#1f1702'], art: <>
    <path d="M50 10L61 37L90 40L68 59L75 88L50 72L25 88L32 59L10 40L39 37Z" fill="#ffd84d" stroke="#fff0b3" strokeWidth="2" strokeLinejoin="round" />{eyes(50, 8, '#3a2a00', 3)}<path d="M42 58Q50 66 58 58" fill="none" stroke="#3a2a00" strokeWidth="3" strokeLinecap="round" /></> },
  // Classic opponents. All fictional.
  rookie: { bg: ['#2f7a4a', '#081a10'], art: <>
    <path d="M26 100Q28 76 50 74Q72 76 74 100Z" fill="#2ed39a" /><path d="M44 74L50 84L56 74" fill="#1fa876" />
    <circle cx="50" cy="50" r="23" fill="#f3d2ad" /><circle cx="35" cy="60" r="4" fill="#f4a3a0" opacity=".7" /><circle cx="65" cy="60" r="4" fill="#f4a3a0" opacity=".7" />
    <path d="M27 46Q27 22 51 22Q73 23 74 44Z" fill="#2ed39a" /><path d="M27 46Q28 38 33 34" stroke="#1fa876" strokeWidth="3" fill="none" /><path d="M72 40Q86 40 90 47L72 47Z" fill="#1fa876" /><circle cx="51" cy="22" r="3" fill="#eafff6" />
    {eyes(52, 9, '#fff', 4.8)}<path d="M41 62Q50 71 59 62" stroke="#6b3420" strokeWidth="3" fill="none" strokeLinecap="round" /></> },
  scout: { bg: ['#55622b', '#12160a'], art: <>
    <path d="M24 100Q26 78 50 76Q74 78 76 100Z" fill="#6f7a3c" /><path d="M36 74L64 74L50 90Z" fill="#e0782a" />
    <circle cx="50" cy="54" r="20" fill="#e2b48a" />{eyes(54, 8, '#fff', 3.6)}<path d="M43 64Q50 68 57 64" stroke="#5b3420" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <ellipse cx="50" cy="38" rx="35" ry="7" fill="#8a6a3a" /><path d="M33 38Q35 16 50 16Q65 16 67 38Z" fill="#a8844c" /><path d="M34 33H66" stroke="#4d3a1c" strokeWidth="4" /><path d="M43 18L50 24L57 18" stroke="#8a6a3a" strokeWidth="2" fill="none" /></> },
  ace: { bg: ['#1f5590', '#06121f'], art: <>
    <path d="M30 86Q50 94 70 86L88 96L72 100L60 92Q50 96 40 92L28 100L12 96Z" fill="#f4f4ef" />
    <path d="M25 52Q25 20 50 20Q75 20 75 52V66H25Z" fill="#6b4428" /><path d="M33 44H67V64Q67 80 50 82Q33 80 33 64Z" fill="#f0c8a0" />
    <path d="M37 50L46 49M63 50L54 49" stroke="#3a2412" strokeWidth="2.5" strokeLinecap="round" />{eyes(56, 8.5, '#fff', 3.5)}<path d="M43 70Q52 74 60 66" stroke="#6b3420" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    <path d="M24 36H76" stroke="#3a2412" strokeWidth="4" /><circle cx="39" cy="35" r="9" fill="#9fd8ff" stroke="#d8b04a" strokeWidth="3" /><circle cx="61" cy="35" r="9" fill="#9fd8ff" stroke="#d8b04a" strokeWidth="3" /><path d="M34 31L39 28M56 31L61 28" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></> },
  cavalier: { bg: ['#3d5068', '#0a0f17'], art: <>
    <path d="M50 22Q58 4 80 8Q64 12 59 24Z" fill="#e5484d" /><path d="M24 100Q26 82 50 80Q74 82 76 100Z" fill="#7f8c99" /><path d="M42 84H58V100H42Z" fill="#e5484d" />
    <path d="M27 58Q27 22 50 20Q73 22 73 58V78Q50 90 27 78Z" fill="#c0cbd5" stroke="#6c7a88" strokeWidth="2" /><path d="M50 22V44M50 56V84" stroke="#6c7a88" strokeWidth="2" />
    <rect x="31" y="45" width="38" height="8" rx="2" fill="#0a0f17" /><circle cx="41" cy="49" r="2.4" fill="#ffd23f" /><circle cx="59" cy="49" r="2.4" fill="#ffd23f" />
    <path d="M38 62V72M44 62V74M56 62V74M62 62V72" stroke="#6c7a88" strokeWidth="2.5" strokeLinecap="round" /></> },
  bishop: { bg: ['#3d2c6b', '#0c0a1c'], art: <>
    <path d="M26 100Q28 76 50 74Q72 76 74 100Z" fill="#6a4fb0" /><path d="M33 82L70 100" stroke="#f2b632" strokeWidth="4" />
    <circle cx="50" cy="56" r="18" fill="#d9a982" /><path d="M40 63Q50 68 60 63" stroke="#5b3420" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <circle cx="43" cy="55" r="5.5" fill="#fff" opacity=".9" stroke="#f2b632" strokeWidth="2" /><circle cx="57" cy="55" r="5.5" fill="#fff" opacity=".9" stroke="#f2b632" strokeWidth="2" /><path d="M48.5 55H51.5" stroke="#f2b632" strokeWidth="2" /><circle cx="43" cy="55.5" r="2" fill="#1a1030" /><circle cx="57" cy="55.5" r="2" fill="#1a1030" />
    <path d="M35 42Q35 16 50 9Q65 16 65 42Z" fill="#ece6f7" /><path d="M44 20L58 33" stroke="#3d2c6b" strokeWidth="3" /><circle cx="50" cy="8" r="3.4" fill="#f2b632" /><path d="M35 40H65" stroke="#f2b632" strokeWidth="3" /></> },
  master: { bg: ['#5e1c1c', '#130505'], art: <>
    <path d="M20 100Q24 80 50 78Q76 80 80 100Z" fill="#202326" /><path d="M41 80L50 96L59 80Z" fill="#f4f4f4" /><path d="M43 83L50 87L57 83V91L50 87L43 91Z" fill="#c43b3b" />
    <path d="M32 40H68V62Q68 76 50 78Q32 76 32 62Z" fill="#e6c09a" /><path d="M30 46Q28 20 52 19Q74 21 70 46Q64 30 46 31Q36 33 30 46Z" fill="#1d1d1f" />
    <path d="M37 47L46 49M63 47L54 49" stroke="#1d1d1f" strokeWidth="3" strokeLinecap="round" />{eyes(54, 8.5, '#fff', 3)}<path d="M44 67H56" stroke="#6b3420" strokeWidth="2.4" strokeLinecap="round" /></> },
  grandmaster: { bg: ['#6b4f0e', '#140e02'], art: <>
    <path d="M22 100Q26 80 50 78Q74 80 78 100Z" fill="#4a2a72" /><path d="M30 52Q50 64 70 52Q72 86 50 98Q28 86 30 52Z" fill="#f1f1ea" />
    <path d="M34 34H66V54Q66 64 50 66Q34 64 34 54Z" fill="#d8b48e" /><path d="M30 50Q28 26 50 24Q72 26 70 50Q66 38 50 36Q34 38 30 50Z" fill="#e9e9e2" />
    {eyes(48, 8, '#7ff7d8', 3.2)}<path d="M40 44L46 45M60 44L54 45" stroke="#e9e9e2" strokeWidth="3" strokeLinecap="round" /><path d="M44 60Q50 57 56 60" stroke="#8b8b80" strokeWidth="2" fill="none" />
    <path d="M28 36Q50 16 72 36" stroke="#d8a630" strokeWidth="3" fill="none" />{[[30, 33, -40], [36, 27, -30], [43, 23, -15], [57, 23, 15], [64, 27, 30], [70, 33, 40]].map(([x, y, r]) => <ellipse key={x} cx={x} cy={y} rx="4" ry="2" fill="#f2c94c" transform={`rotate(${r} ${x} ${y})`} />)}</> }
}

export const Avatar = memo(function Avatar({ src, className = '', label }: { src: string; className?: string; label?: string }) {
  const key = src.startsWith('builtin:') ? src.slice(8) : null
  if (!key) return <span className={`avatar ${className}`}><img src={src} alt={label ?? ''} draggable={false} /></span>
  const a = AVATARS[key] ?? AVATARS.robot
  return (
    <span className={`avatar ${className}`} role="img" aria-label={label ?? key}>
      <svg viewBox="0 0 100 100">
        <defs><radialGradient id={`av-${key}`} cx=".5" cy=".3" r=".9"><stop offset="0" stopColor={a.bg[0]} /><stop offset="1" stopColor={a.bg[1]} /></radialGradient></defs>
        <rect width="100" height="100" fill={`url(#av-${key})`} />{a.art}
      </svg>
    </span>
  )
})
