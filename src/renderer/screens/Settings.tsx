import { useEffect, useState, type ReactNode } from 'react'
import type { LinkTarget } from '@shared/api'
import { expiredMatches } from '@shared/library'
import { BOARD_THEMES, MUSIC_TRACKS, PIECE_CODES, PIECE_SHAPES, PIECE_THEMES, RESOLUTIONS, type MusicTrack, type PieceCode, type Settings } from '@shared/schema'
import type { Color, PieceSymbol } from 'chess.js'
import { audio } from '../game/audio'
import { localVoices, say } from '../game/voice'
import { api, errorText, useStore } from '../store'
import { LogoMark } from '../ui/art'
import { Board } from '../ui/Board'
import { AvatarPicker, Button, Choice, ColourBox, Field, percent, plural, Select, Slider, Stage, Toggle } from '../ui/controls'
import { Piece } from '../ui/pieces'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const TABS = ['Profile', 'Audio', 'Display', 'Themes', 'Storage', 'Engine', 'Updates', 'About'] as const
export const MUSIC_NAMES: Record<MusicTrack, string> = { emerald: 'Emerald Hall', midnight: 'Midnight', clockwork: 'Clockwork', march: 'March of the Rooks', embers: 'Embers', none: 'No music' }
const VOLUMES = [['masterVolume', 'Master volume', ''], ['musicVolume', 'Music volume', ''], ['sfxVolume', 'Sound effects volume', 'Moves, captures and results'], ['abilityVolume', 'Ability volume', 'Activations and awakenings'], ['uiVolume', 'Interface volume', 'Buttons and menus'], ['voiceVolume', 'Voice volume', 'Spoken bot dialogue']] as const

export function SettingsScreen({ tab: first }: { tab?: 'Updates' }) {
  const { settings: s, updateSettings: set, info, go, toast } = useStore()
  const [tab, setTab] = useState<(typeof TABS)[number]>(first ?? 'Profile')
  const link = (t: LinkTarget) => void api.app.openLink(t).catch((e) => toast(errorText(e), 'error'))
  // Leaving the screen goes back to the menu tune if the match tune was being previewed.
  useEffect(() => () => audio.setScene('menu'), [])
  const noRepo = info && !info.repoUrl
  const engine = info?.engines.find((e) => e.id === s.engineId) ?? info?.engines[0]
  return (
    <Stage title="Settings" className="editor">
      <div className="editor-side"><div className="tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div><small>v{info?.version}</small></div>
      <div className="editor-main">
        {tab === 'Audio' && <>
          {VOLUMES.map(([key, label, hint]) => <Field key={key} label={label.replace(' volume', '')} hint={hint || undefined}><Slider label={label} min={0} max={100} value={s[key]} format={percent} onChange={(v) => set({ [key]: v })} /></Field>)}
          <Field label="Menu music"><Select label="Menu music" value={s.menuMusic} onChange={(menuMusic) => set({ menuMusic })} options={MUSIC_TRACKS.map((t) => [t, MUSIC_NAMES[t]] as const)} /></Field>
          <Field label="Match music" hint="Listen plays it here until you leave"><div className="row"><Select label="Match music" value={s.matchMusic} onChange={(matchMusic) => set({ matchMusic })} options={MUSIC_TRACKS.map((t) => [t, MUSIC_NAMES[t]] as const)} /><Button kind="small" onClick={() => audio.setScene('match')}>Listen</Button></div></Field>
          <Field label="Bot voices" hint={localVoices().length ? 'Offline Windows voices; choose each bot’s voice in its editor' : 'No offline voice is installed in Windows'}><div className="row"><Toggle label="Bot voices" value={s.botVoices} onChange={(botVoices) => set({ botVoices })} />
            <Button kind="small" onClick={() => { if (!say('Good luck. You will need it.', { enabled: true, name: '', pitch: 0.8, rate: 1 }, s)) toast('No voice could be played. Check the voice volume and the Windows speech settings.', 'error') }}>Test voice</Button></div></Field>
        </>}
        {tab === 'Profile' && <Profile />}
        {tab === 'Storage' && <StorageTab />}
        {tab === 'Display' && <>
          <Field label="Fullscreen" hint="F11 or Alt+Enter at any time"><Toggle label="Fullscreen" value={s.fullscreen} onChange={(fullscreen) => set({ fullscreen })} /></Field>
          <Field label="Resolution" hint="Window size when not fullscreen"><Select label="Resolution" value={s.resolution} onChange={(resolution) => set({ resolution })} options={RESOLUTIONS.map((r) => [r, r.replace('x', ' × ')] as const)} /></Field>
          <Field label="Background FPS limit" hint="Limits the animated scenery"><Choice label="FPS limit" value={s.fpsLimit} onChange={(fpsLimit) => set({ fpsLimit })} options={[[30, '30'], [60, '60'], [120, '120'], [0, 'Unlimited']]} /></Field>
          <Field label="Animation quality"><Choice label="Animation quality" value={s.animationQuality} onChange={(animationQuality) => set({ animationQuality })} options={[['off', 'Off'], ['low', 'Low'], ['high', 'High']]} /></Field>
        </>}
        {tab === 'Themes' && <div className="theme-tab"><div>
          <Field label="Board"><Choice label="Board theme" value={s.boardTheme} onChange={(boardTheme) => set({ boardTheme })} options={BOARD_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
          {s.boardTheme === 'custom' && <Field label="Board colours"><div className="row wrap"><ColourBox label="Light squares" value={s.customBoard.light} onChange={(light) => set({ customBoard: { ...s.customBoard, light } })} /><ColourBox label="Dark squares" value={s.customBoard.dark} onChange={(dark) => set({ customBoard: { ...s.customBoard, dark } })} /></div></Field>}
          <Field label="Pieces"><Choice label="Piece theme" value={s.pieceTheme} onChange={(pieceTheme) => set({ pieceTheme })} options={PIECE_THEMES.map((t) => [t, cap(t)] as const)} /></Field>
          {s.pieceTheme === 'custom' && <CustomPieceEditor s={s} set={set} />}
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
            <Button onClick={() => go({ name: 'changelog' })}>View changelog</Button><Button onClick={() => go({ name: 'credits' })}>Credits</Button><Button onClick={() => go({ name: 'tutorial' })}>Tutorial</Button><Button disabled={!!noRepo} onClick={() => link('repo')}>GitHub repository</Button><Button disabled={!!noRepo} onClick={() => link('issues')}>Report a bug</Button>
            <Button onClick={() => link('stockfish')}>Stockfish website</Button><Button onClick={() => link('stockfish-source')}>Stockfish source</Button><Button onClick={() => link('licence')}>Licence</Button><Button onClick={() => void api.app.openDataFolder()}>Open save folder</Button>
          </div>
          {noRepo && <p className="notice">The GitHub buttons are off because this build has no repository address yet.</p>}
        </div>}
      </div>
    </Stage>
  )
}

const PIECE_LABELS: Record<PieceSymbol, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }

function CustomPieceEditor({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const toast = useStore((x) => x.toast)
  const c = s.customPieces
  const change = (p: Partial<Settings['customPieces']>) => set({ customPieces: { ...c, ...p } })
  const pick = async (code: PieceCode) => {
    try { const img = await api.library.pickImage(128); if (img) change({ images: { ...useStore.getState().settings.customPieces.images, [code]: img } }) } catch (e) { toast(errorText(e), 'error') }
  }
  return (
    <>
      <Field label="Shape"><Choice label="Piece shape" value={c.shape} onChange={(shape) => change({ shape })} options={PIECE_SHAPES.map((x) => [x, cap(x)] as const)} /></Field>
      <Field label="Piece colours"><div className="row wrap">
        <ColourBox label="White" value={c.whiteFill} onChange={(whiteFill) => change({ whiteFill })} /><ColourBox label="White outline" value={c.whiteLine} onChange={(whiteLine) => change({ whiteLine })} />
        <ColourBox label="Black" value={c.blackFill} onChange={(blackFill) => change({ blackFill })} /><ColourBox label="Black outline" value={c.blackLine} onChange={(blackLine) => change({ blackLine })} /></div></Field>
      <Field label="Own pictures" hint="Optional. Square PNG files with a clear background work best."><div>
        <div className="piece-slots">{PIECE_CODES.map((code) => {
          const color = code[0] as Color; const type = code[1] as PieceSymbol
          return <button key={code} aria-label={`Picture for the ${color === 'w' ? 'white' : 'black'} ${PIECE_LABELS[type]}`} onClick={() => void pick(code)}><Piece type={type} color={color} theme="custom" custom={c} /></button>
        })}</div>
        {Object.keys(c.images).length > 0 && <Button kind="small" onClick={() => change({ images: {} })}>Remove all pictures</Button>}</div></Field>
    </>
  )
}

function Profile() {
  const { settings: s, updateSettings: set, matches } = useStore()
  const [name, setName] = useState(s.playerName)
  const mine = matches.filter((m) => m.mode === 'play' && m.result !== '*')
  const won = mine.filter((m) => m.result === (m.white.kind === 'human' ? '1-0' : '0-1')).length
  const drawn = mine.filter((m) => m.result === '1/2-1/2').length
  return (
    <>
      <Field label="Your name" hint="Shown in matches and in exported games"><input type="text" aria-label="Player name" maxLength={24} value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) set({ playerName: e.target.value.trim() }) }} onBlur={() => setName(useStore.getState().settings.playerName)} /></Field>
      <Field label="Your avatar"><AvatarPicker value={s.playerAvatar} onChange={(playerAvatar) => set({ playerAvatar })} /></Field>
      <Field label="Saved matches"><span>{mine.length ? `${won} won, ${drawn} drawn, ${mine.length - won - drawn} lost` : 'None yet'}</span></Field>
      <p className="notice">Your profile stays on this computer. Your name is only included in PGN files that you export.</p>
    </>
  )
}

const LIMITS = [50, 100, 200, 500, 1000, 5000, 0]
function StorageTab() {
  const { settings: s, updateSettings, matches, ask, enforceHistory } = useStore()
  const change = (p: Partial<Pick<Settings, 'keepMatches' | 'keepBattles'>>) => {
    const apply = () => { updateSettings(p); enforceHistory() }
    const old = expiredMatches(matches, { ...s, ...p }).length
    if (old) ask({ title: `Remove ${plural(old, 'old match', 'old matches')}?`, text: 'The oldest matches over the new limit will be deleted for good. Kept and imported matches stay.', yes: 'Remove', danger: true, run: apply })
    else apply()
  }
  const options = (now: number) => [...new Set([...LIMITS, now])].sort((a, b) => (a || Infinity) - (b || Infinity)).map((n) => [String(n), n ? `Latest ${n}` : 'Unlimited'] as const)
  const count = (mode: string) => matches.filter((m) => m.mode === mode).length
  return (
    <>
      <Field label="Keep your matches" hint={`${count('play')} saved now`}><Select label="Match limit" value={String(s.keepMatches)} onChange={(v) => change({ keepMatches: Number(v) })} options={options(s.keepMatches)} /></Field>
      <Field label="Keep bot battles" hint={`${count('battle')} saved now`}><Select label="Battle limit" value={String(s.keepBattles)} onChange={(v) => change({ keepBattles: Number(v) })} options={options(s.keepBattles)} /></Field>
      <p className="notice">When a limit is reached, the oldest matches are deleted for good. Imported matches and matches marked Keep are never removed, and neither are bots, coaches or the leaderboard.</p>
      <Button onClick={() => void api.app.openDataFolder()}>Open save folder</Button>
    </>
  )
}

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`)

function Updates({ noRepo, link }: { noRepo: boolean; link: (t: LinkTarget) => void }) {
  const { settings: s, updateSettings: set, info, toast, update: u } = useStore()
  useEffect(() => { void api.updates.state().then((update) => useStore.setState({ update })) }, [])
  const act = (p: Promise<unknown>) => void p.catch((e) => toast(errorText(e), 'error'))
  const busy = u.status === 'checking' || u.status === 'downloading'
  return (
    <>
      <Field label="Installed version"><strong>{info?.version}</strong></Field>
      <Field label="Channel" hint="Beta includes alpha and beta versions. Until the first stable release, Stable finds them too."><Choice label="Update channel" value={s.updateChannel} onChange={(updateChannel) => set({ updateChannel })} options={[['stable', 'Stable'], ['beta', 'Beta']]} /></Field>
      <Field label="Check at startup" hint="Asks GitHub once per start. Nothing about you or your games is sent."><Toggle label="Check for updates at startup" value={s.checkUpdatesOnStart} onChange={(checkUpdatesOnStart) => set({ checkUpdatesOnStart })} /></Field>
      <div className="update-box" data-testid="update-state">
        {u.status === 'idle' && <p>{s.checkUpdatesOnStart ? 'StockChess has not checked yet.' : 'StockChess only goes online when you check for updates.'}</p>}
        {u.status === 'checking' && <p>Checking…</p>}
        {u.status === 'current' && <p>You have the latest version.</p>}
        {u.status === 'offline' && <p>No internet connection. You can keep playing offline.</p>}
        {u.status === 'unavailable' && <p>{u.reason}</p>}
        {u.status === 'error' && <><p className="update-error" data-testid="update-error">{u.message}</p>
          <Button onClick={() => act(u.retry === 'download' ? api.updates.download() : api.updates.check())}>Try again</Button></>}
        {u.status === 'downloading' && <>
          <h3>Downloading version {u.version}</h3>
          <div className="loading-bar" role="progressbar" aria-valuenow={u.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Download progress"><div style={{ width: `${u.percent}%` }} /></div>
          <p className="muted" data-testid="update-progress">{u.percent}%{u.total ? ` · ${size(u.transferred)} of ${size(u.total)}` : ''}{u.bytesPerSecond ? ` · ${size(u.bytesPerSecond)}/s` : ''}</p>
          <p className="muted">You can keep playing while it downloads.</p></>}
        {(u.status === 'available' || u.status === 'downloaded') && <>
          <h3>Version {u.version}{u.version === s.skippedVersion ? ' (skipped)' : ''}</h3>
          <pre className="update-notes" data-testid="update-notes">{u.notes || 'No release notes.'}</pre>
          {u.status === 'available' && u.refusal && <p className="notice update-error" data-testid="update-refusal">{u.refusal}</p>}
          {u.status === 'available' && u.canInstall && <p className="muted">Signed by the StockChess owner. The download is checked against that signature before it is used.</p>}
          {u.status === 'downloaded' && !u.portable && <p className="muted">Downloaded and verified. Installing closes StockChess for a moment and starts it again. Your bots, coaches, settings and matches are kept.</p>}
          {u.status === 'downloaded' && u.portable && <p className="muted" data-testid="portable-ready">Downloaded and verified: {u.file}. Close StockChess, then use the new file instead of the old one. Your saves are shared, so nothing is lost.</p>}
          <div className="row wrap">
            {u.status === 'available' && u.canInstall && <Button kind="primary" testId="update-download" onClick={() => act(api.updates.download())}>{u.portable ? 'Download new portable version' : 'Download update'}</Button>}
            {u.status === 'available' && !u.canInstall && <Button kind="primary" onClick={() => link('releases')}>Open releases page</Button>}
            {u.status === 'downloaded' && !u.portable && <Button kind="primary" testId="update-install" onClick={() => act(api.updates.install())}>Install and restart</Button>}
            {u.status === 'downloaded' && u.portable && <Button kind="primary" onClick={() => act(api.updates.reveal())}>Show file</Button>}
            {u.status === 'available' && <Button onClick={() => set({ skippedVersion: u.version })}>Skip this version</Button>}
          </div></>}
      </div>
      <Button disabled={busy} testId="update-check" onClick={() => act(api.updates.check())}>Check for updates</Button>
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
