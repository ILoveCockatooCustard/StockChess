import { Component, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { audio } from './game/audio'
import { AnalysisScreen } from './screens/Analysis'
import { BattleScreen } from './screens/Battle'
import { BotEditor, BotsScreen } from './screens/Bots'
import { CalculatorScreen } from './screens/Calculator'
import { CoachEditor, CoachesScreen } from './screens/Coaches'
import { GameScreen } from './screens/Game'
import { HistoryScreen } from './screens/History'
import { LoadingScreen, MenuScreen } from './screens/Menu'
import { PlayScreen } from './screens/Play'
import { CreditsScreen } from './screens/Credits'
import { ChangelogScreen, SettingsScreen } from './screens/Settings'
import { TutorialScreen } from './screens/Tutorial'
import { api, useStore, type Screen } from './store'
import { Backdrop } from './ui/Backdrop'
import { Button, Overlays } from './ui/controls'
import { DebugOverlay } from './ui/Debug'

function View({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case 'loading': return <LoadingScreen />
    case 'menu': return <MenuScreen />
    case 'play': return <PlayScreen />
    case 'game': return <GameScreen key={screen.key} config={screen.config} evalBar={screen.evalBar} restore={screen.restore} />
    case 'bots': return <BotsScreen />
    case 'bot-editor': return <BotEditor key={screen.bot.id} initial={screen.bot} tab={screen.tab} />
    case 'coaches': return <CoachesScreen />
    case 'coach-editor': return <CoachEditor key={screen.coach.id} initial={screen.coach} />
    case 'battle': return <BattleScreen />
    case 'analysis': return <AnalysisScreen matchId={screen.matchId} />
    case 'calculator': return <CalculatorScreen fen={screen.fen} back={screen.back} />
    case 'history': return <HistoryScreen />
    case 'settings': return <SettingsScreen tab={screen.tab} />
    case 'changelog': return <ChangelogScreen />
    case 'credits': return <CreditsScreen />
    case 'tutorial': return <TutorialScreen />
  }
}

function App() {
  const screen = useStore((s) => s.screen)
  const quality = useStore((s) => s.settings.animationQuality)
  useEffect(() => api.library.onSettings((settings) => { useStore.setState({ settings }); audio.configure(settings) }), [])

  useEffect(() => api.updates.onState((update) => useStore.setState({ update })), [])
  // One check per start, unless the player switched it off. The result appears as a banner, never during a match.
  const ready = screen.name === 'menu'
  useEffect(() => {
    if (!ready || !useStore.getState().settings.checkUpdatesOnStart || sessionStorage.getItem('update-checked')) return
    sessionStorage.setItem('update-checked', '1')
    api.updates.check().catch(() => {})
  }, [ready])

  return (
    <div className={`app quality-${quality}`}>
      <Backdrop intense={screen.name === 'menu' || screen.name === 'loading'} />
      <main key={screen.name === 'analysis' ? `analysis-${screen.matchId}` : screen.name} className="screen"><View screen={screen} /></main>
      {quality !== 'off' && <div key={`wipe-${screen.name}`} className="wipe" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 14}ms` }} />)}</div>}
      <UpdateBanner />
      <Overlays />
      <DebugOverlay />
    </div>
  )
}

/** In-game notice of a new version. Hidden in matches and bot battles, so play is never interrupted. */
function UpdateBanner() {
  const { update: u, screen, settings, go } = useStore()
  const [closed, setClosed] = useState('')
  const version = u.status === 'available' || u.status === 'downloaded' || u.status === 'downloading' ? u.version : ''
  if (!version || closed === version || version === settings.skippedVersion) return null
  if (['game', 'battle', 'loading', 'tutorial', 'settings'].includes(screen.name)) return null
  const text = u.status === 'downloading' ? `Downloading StockChess ${version}: ${u.percent}%` : u.status === 'downloaded' ? `StockChess ${version} is ready to ${u.portable ? 'use' : 'install'}` : `StockChess ${version} is available`
  return (
    <aside className="update-banner" data-testid="update-banner" role="status">
      <strong>{text}</strong>
      <Button kind="small" onClick={() => go({ name: 'settings', tab: 'Updates' })}>View</Button>
      <button className="update-close" aria-label="Hide until next start" onClick={() => setClosed(version)}>×</button>
    </aside>
  )
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { void api.app.reportError(error.stack ?? String(error)) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="app crash"><h1>Something broke</h1><p>{this.state.error.message}</p><p className="muted">A crash report was saved on this computer. Your bots, coaches and finished matches are safe.</p>
        <Button kind="primary" onClick={() => { this.setState({ error: null }); useStore.getState().go({ name: 'menu' }) }}>Back to main menu</Button><Button onClick={() => void api.app.openDataFolder()}>Open save folder</Button></div>
    )
  }
}

addEventListener('unhandledrejection', (e) => void api.app.reportError(e.reason instanceof Error ? (e.reason.stack ?? e.reason.message) : String(e.reason)))
createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>)
