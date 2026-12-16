import { useEffect, useState, type ReactNode } from 'react'
import type { LinkTarget, UpdateState } from '@shared/api'
import { BOARD_THEMES, PIECE_THEMES, RESOLUTIONS } from '@shared/schema'
import { api, errorText, useStore } from '../store'
import { LogoMark } from '../ui/art'
import { Board } from '../ui/Board'
import { Button, Choice, Field, percent, Select, Slider, Stage, Toggle } from '../ui/controls'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const TABS = ['Audio', 'Display', 'Themes', 'Engine', 'Updates', 'About'] as const

export function SettingsScreen() {
  const { settings: s, updateSettings: set, info, go, toast } = useStore()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Audio')
  const link = (t: LinkTarget) => void api.app.openLink(t).catch((e) => toast(errorText(e), 'error'))
  const noRepo = info && !info.repoUrl
  const engine = info?.engines.find((e) => e.id === s.engineId) ?? info?.engines[0]
  return (
    <Stage title="Settings" className="editor">
      <div className="editor-side"><div className="tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div><small>v{info?.version}</small></div>
      <div className="editor-main">
        {tab === 'Audio' && <>
          <Field label="Master volume"><Slider label="Master volume" min={0} max={100} value={s.masterVolume} format={percent} onChange={(masterVolume) => set({ masterVolume })} /></Field>
          <Field label="Music"><Slider label="Music volume" min={0} max={100} value={s.musicVolume} format={percent} onChange={(musicVolume) => set({ musicVolume })} /></Field>
          <Field label="Sound effects"><Slider label="Sound effects volume" min={0} max={100} value={s.sfxVolume} format={percent} onChange={(sfxVolume) => set({ sfxVolume })} /></Field>
        </>}
        {tab === 'Display' && <>
          <Field label="Fullscreen" hint="F11 or Alt+Enter at any time"><Toggle label="Fullscreen" value={s.fullscreen} onChange={(fullscreen) => set({ fullscreen })} /></Field>
          <Field label="Resolution" hint="Window size when not fullscreen"><Select label="Resolution" value={s.resolution} onChange={(resolution) => set({ resolution })} options={RESOLUTIONS.map((r) => [r, r.replace('x', ' × ')] as const)} /></Field>
          <Field label="Background FPS limit" hint="Limits the animated scenery"><Choice label="FPS limit" value={s.fpsLimit} onChange={(fpsLimit) => set({ fpsLimit })} options={[[30, '30'], [60, '60'], [120, '120'], [0, 'Unlimited']]} /></Field>
          <Field label="Animation quality"><Choice label="Animation quality" value={s.animationQuality} onChange={(animationQuality) => set({ animationQuality })} options={[['off', 'Off'], ['low', 'Low'], ['high', 'High']]} /></Field>
        </>}
        {tab === 'Themes' && <div className="theme-tab"><div>
          <Field label="Board"><Choice label="Board theme" value={s.boardTheme} onChange={(boardTheme) => set({ boardTheme })} options={BOARD_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
          <Field label="Pieces"><Choice label="Piece theme" value={s.pieceTheme} onChange={(pieceTheme) => set({ pieceTheme })} options={PIECE_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
        </div><div className="preview"><Board fen="r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 1" /></div></div>}
        {tab === 'Engine' && <>
          <Field label="Engine"><Select label="Engine version" value={engine?.id ?? ''} onChange={(engineId) => set({ engineId })} options={(info?.engines ?? []).map((e) => [e.id, `${e.name} ${e.version}${e.available ? '' : ' (not installed)'}`] as const)} /></Field>
          <Field label="CPU threads" hint={`This computer has ${info?.cpuThreads ?? '?'}`}><Slider label="CPU threads" min={1} max={Math.max(1, info?.cpuThreads ?? 1)} value={Math.min(s.engineThreads, info?.cpuThreads ?? 1)} onChange={(engineThreads) => set({ engineThreads })} /></Field>
          <Field label="Memory" hint="Per engine; a match uses two, a bot battle three"><Select label="Engine memory" value={String(s.engineHashMb)} onChange={(v) => set({ engineHashMb: Number(v) })} options={[16, 32, 64, 128, 256, 512, 1024, 2048, 4096].filter((m) => m <= (info?.memoryMb ?? 4096) / 8 || m === s.engineHashMb || m === 16).map((m) => [String(m), `${m} MB`] as const)} /></Field>
          <Field label="Maximum thinking time" hint="Caps every bot"><Slider label="Maximum thinking time" min={500} max={30000} step={500} value={s.maxThinkMs} format={(v) => `${v / 1000} s`} onChange={(maxThinkMs) => set({ maxThinkMs })} /></Field>
        </>}
        {tab === 'Updates' && <Updates noRepo={!!noRepo} link={link} />}
        {tab === 'About' && <div className="about">
          <LogoMark className="menu-mark" /><h2>StockChess {info?.version}</h2>
          <p>Free software under the GNU General Public License v3. You may use, study, share and improve it.</p>
          <p>Chess engine: <b>{engine?.name} {engine?.version}</b> by the Stockfish developers, also GPL v3. The exact source code ships in the <code>engines</code> folder of this installation and is available online.</p>
          <p className="muted">Electron {info?.electron} · {info?.platform} · bot format {info?.schemas.bot}, coach format {info?.schemas.coach}, save format {info?.schemas.save}</p>
          <div className="row wrap">
            <Button onClick={() => go({ name: 'changelog' })}>View changelog</Button><Button disabled={!!noRepo} onClick={() => link('repo')}>GitHub repository</Button><Button disabled={!!noRepo} onClick={() => link('issues')}>Report a bug</Button>
            <Button onClick={() => link('stockfish')}>Stockfish website</Button><Button onClick={() => link('stockfish-source')}>Stockfish source</Button><Button onClick={() => link('licence')}>Licence</Button><Button onClick={() => void api.app.openDataFolder()}>Open save folder</Button>
          </div>
          {noRepo && <p className="notice">The GitHub buttons are off because this build has no repository address yet.</p>}
        </div>}
      </div>
    </Stage>
  )
}

function Updates({ noRepo, link }: { noRepo: boolean; link: (t: LinkTarget) => void }) {
  const { settings: s, updateSettings: set, info, toast } = useStore()
  const [u, setU] = useState<UpdateState>({ status: 'idle' })
  useEffect(() => api.updates.onState(setU), [])
  const act = (p: Promise<unknown>) => void p.catch((e) => toast(errorText(e), 'error'))
  return (
    <>
      <Field label="Installed version"><strong>{info?.version}</strong></Field>
      <Field label="Channel" hint="Beta includes prereleases"><Choice label="Update channel" value={s.updateChannel} onChange={(updateChannel) => set({ updateChannel })} options={[['stable', 'Stable'], ['beta', 'Beta']]} /></Field>
      <Field label="Check at startup"><Toggle label="Check for updates at startup" value={s.autoCheckUpdates} onChange={(autoCheckUpdates) => set({ autoCheckUpdates })} /></Field>
      <div className="update-box" data-testid="update-state">
        {u.status === 'idle' && <p>StockChess only goes online when you check for updates.</p>}
        {u.status === 'checking' && <p>Checking…</p>}
        {u.status === 'current' && <p>You have the latest version.</p>}
        {u.status === 'offline' && <p>No internet connection. You can keep playing offline.</p>}
        {u.status === 'unavailable' && <p>{u.reason}</p>}
        {u.status === 'error' && <p>{u.message}</p>}
        {u.status === 'downloading' && <><p>Downloading {u.version}</p><div className="loading-bar"><div style={{ width: `${u.percent}%` }} /></div></>}
        {(u.status === 'available' || u.status === 'downloaded') && <>
          <h3>Version {u.version}{u.version === s.skippedVersion ? ' (skipped)' : ''}</h3><pre>{u.notes || 'No release notes.'}</pre>
          {!u.canInstall && <p className="notice">Installing from inside the game is switched off until StockChess releases are signed. Download this version from the releases page.</p>}
          <div className="row wrap">
            {u.canInstall ? (u.status === 'downloaded' ? <Button kind="primary" onClick={() => act(api.updates.install())}>Install and restart</Button> : <Button kind="primary" onClick={() => act(api.updates.download())}>Download</Button>) : <Button kind="primary" onClick={() => link('releases')}>Open releases page</Button>}
            <Button onClick={() => set({ skippedVersion: u.version })}>Skip this version</Button>
          </div></>}
      </div>
      <Button disabled={u.status === 'checking' || u.status === 'downloading'} onClick={() => act(api.updates.check().then(setU))}>Check for updates</Button>
      {noRepo && <p className="notice">This build has no repository address yet, so there is nowhere to look for updates.</p>}
    </>
  )
}

/** Renders the small Markdown subset used by CHANGELOG.md as React nodes, never as HTML. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/).map((p, i) =>
    p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : /^\[.+\]\(/.test(p) ? p.slice(1, p.indexOf(']')) : p)
}

export function ChangelogScreen() {
  const [text, setText] = useState<string | null>(null)
  const version = useStore((s) => s.info?.version)
  useEffect(() => { api.app.changelog().then(setText, () => setText('The changelog could not be opened.')) }, [])
  const blocks = (text ?? '').replace(/\r/g, '').replace(/\n {2,}(?=\S)/g, ' ').split('\n').filter((l) => l.trim() && !l.startsWith('# ') && !/^\[[^\]]+\]:/.test(l))
  return (
    <Stage title="Changelog" subtitle={`You are playing ${version}`}>
      <div className="changelog" data-testid="changelog">{blocks.map((l, i) =>
        l.startsWith('## ') ? <h2 key={i}>{l.slice(3).replace(/[[\]]/g, '')}</h2> : l.startsWith('### ') ? <h3 key={i}>{l.slice(4)}</h3> : l.startsWith('- ') ? <p key={i} className="bullet">{inline(l.slice(2))}</p> : <p key={i}>{inline(l)}</p>)}</div>
    </Stage>
  )
}
