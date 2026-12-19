import { useEffect, useState } from 'react'
import { plural } from '../ui/controls'
import { allBots, api, errorText, useStore, type Screen } from '../store'
import { audio } from '../game/audio'
import { unfinishedConfig } from '../game/match'
import { Avatar, LogoMark } from '../ui/art'
import { eloLabel, rememberOpponent } from './Play'
import { Button } from '../ui/controls'
import { blankBot } from './Bots'

/** Waits for saved data and proves that the engine runs before showing the menu. */
export function LoadingScreen() {
  const { load, go, info } = useStore()
  const [step, setStep] = useState('Loading your library')
  const [progress, setProgress] = useState(15)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void (async () => {
      const shown = performance.now()
      try { await load() } catch (e) { if (live) setError(`Your saved data could not be loaded. ${errorText(e)}`); return }
      if (!live) return
      setProgress(50); setStep('Waking Stockfish')
      try { await api.engine.warmUp() } catch (e) { if (live) setError(errorText(e)); return }
      if (!live) return
      setProgress(100); setStep('Ready')
      const first = !useStore.getState().settings.tutorialDone
      setTimeout(() => live && go({ name: first ? 'tutorial' : 'menu' }), Math.max(350, 1500 - (performance.now() - shown)))
    })()
    return () => { live = false }
  }, [load, go])
  const engine = info?.engines[0]
  return (
    <section className="loading">
      <LogoMark className="loading-mark" /><h1 className="wordmark">Stock<b>Chess</b></h1>
      {error ? <><p className="error-text" role="alert">{error}</p><Button onClick={() => go({ name: 'menu' })}>Continue without engine</Button></>
        : <><div className="loading-bar"><div style={{ width: `${progress}%` }} /></div><p>{step}</p></>}
      <footer>{info && `v${info.version}`}{engine && ` · Powered by ${engine.name} ${engine.version}`}</footer>
    </section>
  )
}

const stage = (version: string): string => {
  const pre = version.split('-')[1]?.split('.')[0]
  if (pre) return pre === 'rc' ? 'Release Candidate' : pre[0].toUpperCase() + pre.slice(1)
  return version.startsWith('0.') ? 'Alpha' : ''
}

export function MenuScreen() {
  const { go, info, ask, savedBots, unfinished, settings, matches } = useStore()
  const resume = unfinished && ({ name: 'game', key: 0, evalBar: unfinished.evalBar, restore: unfinished, config: unfinishedConfig(unfinished, settings.maxThinkMs) } as const)
  const items: [string, Screen | 'exit', string][] = [
    ...(resume ? [['Continue', resume, `${unfinished.bot.name}, move ${Math.floor(unfinished.moves.length / 2) + 1}`] as [string, Screen, string]] : []),
    ['Play', { name: 'play' }, 'Choose an opponent'],
    ['Bot Creator', { name: 'bots' }, 'Build a rival'],
    ['My Bots', { name: 'bots' }, `${savedBots.length} saved`],
    ['Coaches', { name: 'coaches' }, 'Train with a mentor'],
    ['Bot vs Bot', { name: 'battle' }, 'Duels and tournaments'],
    ['Analysis', { name: 'analysis' }, 'Review with Stockfish'],
    ['Move Calculator', { name: 'calculator' }, 'Find the best move'],
    ['Match History', { name: 'history' }, 'Every finished game'],
    ['Settings', { name: 'settings' }, 'Sound, display, engine'],
    ['Exit Game', 'exit', '']
  ]
  const wins = matches.filter((m) => m.mode === 'play' && m.result === (m.white.kind === 'human' ? '1-0' : '0-1')).length
  const [focus, setFocus] = useState(0)
  const engine = info?.engines[0]
  const open = (label: string, s: Screen | 'exit') => {
    audio.play('click')
    if (s === 'exit') ask({ title: 'Exit StockChess?', text: 'Everything is saved.', yes: 'Exit', run: () => void api.app.quit() })
    else if (label === 'Bot Creator') createBot()
    else if (label === 'Continue' && resume) go({ ...resume, key: Date.now() })
    else go(s)
  }
  const createBot = () => go({ name: 'bot-editor', bot: blankBot(info?.version ?? 'unknown') })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-veil')) return
      const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (!d) return
      e.preventDefault()
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('.menu-list button')]
      const next = (buttons.indexOf(document.activeElement as HTMLButtonElement) + d + buttons.length) % buttons.length
      buttons[next].focus()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <section className="menu">
      <header><LogoMark className="menu-mark" /><h1 className="wordmark">Stock<b>Chess</b></h1>
        <button className="profile-chip" onClick={() => { audio.play('click'); go({ name: 'settings' }) }} title="Change your profile"><span><strong>{settings.playerName}</strong><small>{wins ? plural(wins, 'win') : 'No wins yet'}</small></span><Avatar src={settings.playerAvatar} /></button></header>
      <Spotlight />
      <nav className="menu-list" aria-label="Main menu">
        {items.map(([label, target, sub], i) => (
          <button key={label} className={`menu-item ${i === 0 ? 'lead' : ''} ${focus === i ? 'focus' : ''}`} style={{ animationDelay: `${i * 45}ms` }}
            onPointerEnter={() => { if (focus !== i) audio.play('hover'); setFocus(i) }} onFocus={() => setFocus(i)} onClick={() => open(label, target)}>
            <span>{label}</span>{sub && <small>{sub}</small>}
          </button>
        ))}
      </nav>
      <footer>
        <button data-testid="version" onClick={() => { audio.play('click'); go({ name: 'changelog' }) }} title="View changelog">StockChess v{info?.version}{info && stage(info.version) ? ` — ${stage(info.version)}` : ''}</button>
        <div><button onClick={() => { audio.play('click'); go({ name: 'tutorial' }) }}>How to play</button><button onClick={() => { audio.play('click'); go({ name: 'credits' }) }}>Credits</button></div>
        <span>{engine ? `Powered by ${engine.name} ${engine.version}${engine.available ? '' : ' (not installed)'}` : 'No engine installed'}</span>
      </footer>
    </section>
  )
}

/** A rotating rival on the main menu. Choosing one opens the match setup with it selected. */
function Spotlight() {
  const { savedBots, go } = useStore()
  const bots = allBots(savedBots)
  const [i, setI] = useState(() => Math.floor(Math.random() * bots.length))
  useEffect(() => { const t = setInterval(() => setI((x) => x + 1), 7000); return () => clearInterval(t) }, [i])
  const b = bots[i % bots.length]
  return (
    <aside className="spotlight" key={b.id} aria-label="Featured rival">
      <Avatar src={b.avatar} /><div><small>Featured rival</small><h2>{b.name}</h2><em>{eloLabel(b)}</em><p>{b.description}</p>
        <div className="row"><Button kind="small" onClick={() => { rememberOpponent(b.id); go({ name: 'play' }) }}>Challenge</Button><Button kind="small" onClick={() => setI((x) => x + 1)}>Next rival</Button></div></div>
    </aside>
  )
}
