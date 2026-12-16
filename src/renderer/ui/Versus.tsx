// Short title card before a match. Any key or click skips it.
import { useEffect, useRef } from 'react'
import type { MatchConfig, SideConfig } from '../game/match'
import { Avatar } from './art'

const LENGTH_MS = 2200
const nameOf = (s: SideConfig) => (s.kind === 'bot' ? s.bot.name : s.name)
const avatarOf = (s: SideConfig) => (s.kind === 'bot' ? s.bot.avatar : s.avatar)
const detailOf = (s: SideConfig) => (s.kind === 'human' ? 'Challenger' : s.bot.unrestricted ? 'Unrestricted Stockfish' : `${s.bot.startingElo} Elo${s.bot.startingElo < 1320 ? ', simulated' : ''}`)

export function Versus({ config, onDone }: { config: MatchConfig; onDone: () => void }) {
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  useEffect(() => {
    const finish = () => done.current()
    const t = setTimeout(finish, LENGTH_MS)
    // F3 and other function keys keep their own meaning.
    const key = (e: KeyboardEvent) => { if (!/^F\d+$/.test(e.key)) finish() }
    addEventListener('keydown', key)
    return () => { clearTimeout(t); removeEventListener('keydown', key) }
  }, [])
  const human = config.white.kind === 'human' ? config.white : config.black
  const foe = config.white.kind === 'human' ? config.black : config.white
  return (
    <section className="versus-card" data-testid="versus" onClick={onDone} style={{ '--length': `${LENGTH_MS}ms` } as React.CSSProperties}>
      <div className="vs-side vs-left"><Avatar src={avatarOf(human)} /><h2>{nameOf(human)}</h2><p>{detailOf(human)}</p></div>
      <strong>VS</strong>
      <div className="vs-side vs-right"><Avatar src={avatarOf(foe)} /><h2>{nameOf(foe)}</h2><p>{detailOf(foe)}</p></div>
      <small>{config.time ? `${config.time.label} clock` : 'No clock'} · {config.white.kind === 'human' ? 'You play White' : 'You play Black'}</small>
    </section>
  )
}
