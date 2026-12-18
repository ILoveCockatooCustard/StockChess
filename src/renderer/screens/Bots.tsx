import { useEffect, useState } from 'react'
import { BOT_FILTERS, BOT_SORTS, selectBots, type BotFilter, type BotSort } from '@shared/library'
import { OPENINGS } from '@shared/openings'
import { BOT_SCHEMA_VERSION, DIALOGUE_EVENTS, ELO_MAX, ELO_MIN, NATIVE_ELO_MIN, PERSONALITIES, botSchema, newId, type Bot, type DialogueEvent } from '@shared/schema'
import { allBots, api, errorText, isBuiltin, useStore } from '../store'
import { Avatar } from '../ui/art'
import { localVoices, onVoices, say } from '../game/voice'
import { AvatarPicker, Button, Choice, Field, LibraryBar, LinesBox, percent, plural, Select, Slider, Stage, Toggle } from '../ui/controls'
import { RuleBuilder } from '../ui/RuleBuilder'
import { Sandbox } from '../ui/Sandbox'
import { eloLabel } from './Play'

export const blankBot = (version: string, classic = false): Bot => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, createdWith: version, id: newId('bot'), name: classic ? 'New Classic Bot' : 'New Bot', startingElo: 1200, classic })
const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s`
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function BotsScreen() {
  const { savedBots, go, info, saveBot, remove, ask, toast, importFile, leaderboard } = useStore()
  const [view, setView] = useState({ query: '', filter: 'all' as BotFilter, sort: 'default' as BotSort })
  const all = allBots(savedBots)
  const bots = selectBots(all, view, isBuiltin, leaderboard)
  const version = info?.version ?? 'unknown'
  const duplicate = async (b: Bot) => { if (await saveBot({ ...b, id: newId('bot'), name: `${b.name} copy`.slice(0, 40), createdWith: version })) toast(`${b.name} duplicated.`) }
  const exportBot = async (b: Bot) => { try { if (await api.library.exportJson('bot', b)) toast(`${b.name} exported.`) } catch (e) { toast(errorText(e), 'error') } }
  return (
    <Stage title="My bots" subtitle="Your rivals, plus the built-in ones you can edit" actions={<><Button onClick={() => void importFile()}>Import</Button><Button testId="new-classic-bot" onClick={() => go({ name: 'bot-editor', bot: blankBot(version, true) })}>New classic bot</Button><Button kind="primary" testId="new-bot" onClick={() => go({ name: 'bot-editor', bot: blankBot(version) })}>New ability bot</Button></>}>
      <LibraryBar what="bots" query={view.query} onQuery={(query) => setView({ ...view, query })} filter={view.filter} filters={BOT_FILTERS} onFilter={(filter) => setView({ ...view, filter })}
        sort={view.sort} sorts={BOT_SORTS} onSort={(sort) => setView({ ...view, sort })} shown={bots.length} total={all.length} />
      {!bots.length && <p className="notice">No bot matches. Try another word or filter.</p>}
      <div className="library">
        {bots.map((b) => {
          const builtin = isBuiltin(b.id); const edited = builtin && savedBots.some((s) => s.id === b.id)
          return (
            <article key={b.id} className="lib-card" data-testid={`bot-${b.id}`}>
              <Avatar src={b.avatar} />
              <div className="lib-text"><h3>{b.name}</h3><small>{eloLabel(b)} · {b.classic ? 'classic' : 'ability bot'}{builtin ? (edited ? ' · built-in, edited' : ' · built-in') : ''}{b.abilities.length ? ` · ${plural(b.abilities.length, 'ability', 'abilities')}` : ''}</small><p>{b.description}</p></div>
              <div className="lib-actions">
                <Button kind="small" onClick={() => go({ name: 'bot-editor', bot: b })}>Edit</Button>
                {!b.classic && <Button kind="small" onClick={() => go({ name: 'bot-editor', bot: b, tab: 'Test' })}>Test</Button>}
                <Button kind="small" onClick={() => void duplicate(b)}>Duplicate</Button>
                <Button kind="small" onClick={() => void exportBot(b)}>Export</Button>
                {edited && <Button kind="small" onClick={() => ask({ title: `Reset ${b.name}?`, text: 'Your changes to this built-in bot will be moved to the trash folder.', yes: 'Reset', danger: true, run: () => void remove('bots', b.id) })}>Reset</Button>}
                {!builtin && <Button kind="small" onClick={() => ask({ title: `Delete ${b.name}?`, text: 'The bot will be moved to the trash folder in your StockChess data.', yes: 'Delete', danger: true, run: () => void remove('bots', b.id) })}>Delete</Button>}
              </div>
            </article>
          )
        })}
      </div>
    </Stage>
  )
}

const TABS = ['Identity', 'Strength', 'Style', 'Mistakes', 'Dialogue', 'Voice', 'Abilities', 'Test'] as const
export const EVENT_NAMES: Record<DialogueEvent, string> = {
  greeting: 'Match start', checked: 'Is put in check', givesCheck: 'Gives check', capture: 'Captures a piece', losesPiece: 'Loses a piece', losesQueen: 'Loses the queen',
  playerBlunder: 'Player blunders', playerExcellent: 'Player finds the best move', winning: 'Starts winning', losing: 'Starts losing', win: 'Wins', loss: 'Loses', draw: 'Draws'
}

export function BotEditor({ initial, tab: first }: { initial: Bot; tab?: 'Test' }) {
  const { go, ask, saveBot, toast } = useStore()
  const [b, setB] = useState(initial)
  const [tab, setTab] = useState<(typeof TABS)[number]>(first ?? 'Identity')
  const set = (p: Partial<Bot>) => setB((x) => ({ ...x, ...p }))
  const dirty = b !== initial
  const leave = () => (dirty ? ask({ title: 'Discard changes?', text: 'This bot has unsaved changes.', yes: 'Discard', danger: true, run: () => go({ name: 'bots' }) }) : go({ name: 'bots' }))
  const save = async () => {
    const dialogue = Object.fromEntries(Object.entries(b.dialogue).map(([k, v]) => [k, v.filter((l) => l.trim())]).filter(([, v]) => v.length))
    const parsed = botSchema.safeParse({ ...b, dialogue })
    if (!parsed.success) return toast(`${parsed.error.issues[0].path.join(' › ') || 'Bot'}: ${parsed.error.issues[0].message}`, 'error')
    if (await saveBot(parsed.data)) { toast(`${parsed.data.name} saved.`); go({ name: 'bots' }) }
  }
  const setElo = (v: number) => set({ startingElo: v, minElo: Math.min(b.minElo, v), maxElo: Math.max(b.maxElo, v) })
  const tabs = TABS.filter((t) => !b.classic || (t !== 'Abilities' && t !== 'Test'))
  const setType = (classic: boolean) => {
    if (classic === b.classic) return
    if (!classic) return set({ classic })
    const n = b.abilities.length
    const apply = () => { set({ classic: true, abilities: [] }); if (tab === 'Abilities' || tab === 'Test') setTab('Identity') }
    if (n) ask({ title: 'Make this a classic bot?', text: `Classic bots keep one strength for the whole match, so its ${plural(n, 'ability', 'abilities')} will be removed when you save.`, yes: 'Remove abilities', danger: true, run: apply })
    else apply()
  }
  return (
    <Stage title={b.name || 'Unnamed bot'} subtitle="Bot creator" onBack={leave} className="editor" actions={<><Button onClick={leave} sfx="back">Cancel</Button><Button kind="primary" testId="save-bot" onClick={() => void save()}>Save bot</Button></>}>
      <div className="editor-side">
        <Avatar src={b.avatar} /><strong>{eloLabel(b)}</strong><small>{b.classic ? 'Classic bot: fixed strength' : 'Ability bot'}</small>
        <div className="tabs" role="tablist">{tabs.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === 'Abilities' && b.abilities.length ? ` (${b.abilities.length})` : ''}</button>)}</div>
      </div>
      <div className="editor-main">
        {tab === 'Identity' && <>
          <Field label="Type" hint={b.classic ? 'One strength for the whole match' : 'Abilities can change its strength during a match'}><Choice label="Bot type" value={b.classic ? 'classic' : 'ability'} onChange={(v) => setType(v === 'classic')} options={[['classic', 'Classic'], ['ability', 'Ability']]} /></Field>
          <Field label="Name"><input type="text" aria-label="Bot name" data-testid="bot-name" maxLength={40} value={b.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Description"><textarea aria-label="Description" rows={3} maxLength={400} value={b.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Personality" hint="Changes dialogue and draw offers, not strength"><Select label="Personality" value={b.personality} onChange={(personality) => set({ personality })} options={PERSONALITIES.map((p) => [p, cap(p)] as const)} /></Field>
          <Field label="Avatar"><AvatarPicker value={b.avatar} onChange={(avatar) => set({ avatar })} /></Field>
        </>}
        {tab === 'Strength' && <>
          <Field label="Unrestricted Stockfish" hint="No Elo limit and no deliberate mistakes"><Toggle label="Unrestricted Stockfish" value={b.unrestricted} onChange={(unrestricted) => set({ unrestricted })} /></Field>
          {!b.unrestricted && <>
            <Field label={b.classic ? 'Elo' : 'Starting Elo'} hint={b.startingElo < NATIVE_ELO_MIN ? 'Simulated: below 1320, StockChess picks weaker moves from real evaluations' : 'Rated by Stockfish’s own strength limiter'}><Slider label="Starting Elo" value={b.startingElo} min={ELO_MIN} max={ELO_MAX} step={10} onChange={setElo} /></Field>
            {!b.classic && <><Field label="Minimum Elo" hint="Abilities cannot lower it further"><Slider label="Minimum Elo" value={b.minElo} min={ELO_MIN} max={ELO_MAX} step={10} onChange={(v) => set({ minElo: Math.min(v, b.startingElo) })} /></Field>
            <Field label="Maximum Elo" hint="Abilities cannot raise it further"><Slider label="Maximum Elo" value={b.maxElo} min={ELO_MIN} max={ELO_MAX} step={10} onChange={(v) => set({ maxElo: Math.max(v, b.startingElo) })} /></Field></>}
          </>}
          <Field label="Thinking time" hint={!b.unrestricted && b.startingElo < NATIVE_ELO_MIN ? 'Sets the pace only: simulated ratings use a fixed search' : 'Per move, limited by clock and settings'}><Slider label="Thinking time" value={b.thinkTimeMs} min={50} max={10000} step={50} format={seconds} onChange={(thinkTimeMs) => set({ thinkTimeMs })} /></Field>
        </>}
        {tab === 'Style' && <>
          {b.unrestricted && <p className="notice">Unrestricted bots always play Stockfish’s first choice, so style settings other than openings have no effect.</p>}
          <Field label="Aggressiveness" hint="Passive below 50, attacking above"><Slider label="Aggressiveness" value={b.aggressiveness} min={0} max={100} onChange={(aggressiveness) => set({ aggressiveness })} /></Field>
          <Field label="Sacrifices" hint="How much it enjoys offering material"><Slider label="Sacrifices" value={b.sacrifice} min={0} max={100} format={percent} onChange={(sacrifice) => set({ sacrifice })} /></Field>
          <Field label="Risk tolerance" hint="How far from the engine’s choice style may stray"><Slider label="Risk tolerance" value={b.riskTolerance} min={0} max={100} format={percent} onChange={(riskTolerance) => set({ riskTolerance })} /></Field>
          {(['w', 'b'] as const).map((side) => (
            <Field key={side} label={side === 'w' ? 'Openings as White' : 'Openings as Black'} hint="Followed while the game stays in book">
              <div className="chips">{OPENINGS.filter((o) => o.side === side).map((o) => {
                const on = b.openings.includes(o.id)
                return <button key={o.id} aria-pressed={on} className={on ? 'on' : ''} title={o.moves.join(' ')} onClick={() => set({ openings: on ? b.openings.filter((x) => x !== o.id) : [...b.openings, o.id] })}>{o.name}</button>
              })}</div>
            </Field>
          ))}
        </>}
        {tab === 'Mistakes' && <>
          {b.unrestricted && <p className="notice">Unrestricted bots never make deliberate mistakes.</p>}
          <Field label="Allow blunders" hint="Off prevents deliberate blunders. It does not promise perfect play."><Toggle label="Allow blunders" value={b.blundersEnabled} onChange={(blundersEnabled) => set({ blundersEnabled })} /></Field>
          <Field label="Blunder chance" hint="Loses 2.5 pawns or more"><Slider label="Blunder chance" value={b.blunderProbability} min={0} max={100} format={percent} onChange={(blunderProbability) => set({ blunderProbability })} /></Field>
          <Field label="Mistake chance" hint="Loses 1 to 2.5 pawns"><Slider label="Mistake chance" value={b.mistakeProbability} min={0} max={100} format={percent} onChange={(mistakeProbability) => set({ mistakeProbability })} /></Field>
          <Field label="Inaccuracy chance" hint="Loses 0.5 to 1 pawn"><Slider label="Inaccuracy chance" value={b.inaccuracyProbability} min={0} max={100} format={percent} onChange={(inaccuracyProbability) => set({ inaccuracyProbability })} /></Field>
          <Field label="Worst mistake" hint="Largest loss it may choose on purpose"><Slider label="Worst mistake" value={b.maxSeverity} min={50} max={2000} step={50} format={(v) => `${(v / 100).toFixed(1)} pawns`} onChange={(maxSeverity) => set({ maxSeverity })} /></Field>
          <p className="notice">Chances are per move and come on top of the weakness that the Elo rating already includes, so the bot plays below its rating. In our measurements, 10% blunders with 20% mistakes cost a 1000-rated bot about 500 points.</p>
        </>}
        {tab === 'Dialogue' && <>
          <p className="notice">One line per row; one is picked at random. Empty events use the {b.personality} personality.</p>
          <div className="dialogue-grid">{DIALOGUE_EVENTS.map((e) => <label key={e}>{EVENT_NAMES[e]}<LinesBox label={EVENT_NAMES[e]} value={b.dialogue[e] ?? []} onChange={(v) => set({ dialogue: { ...b.dialogue, [e]: v } })} /></label>)}</div>
        </>}
        {tab === 'Voice' && <VoiceTab bot={b} set={set} />}
        {tab === 'Test' && !b.classic && <Sandbox bot={b} />}
        {tab === 'Abilities' && !b.classic && <RuleBuilder rules={b.abilities} onChange={(abilities) => set({ abilities })} />}
      </div>
    </Stage>
  )
}

function VoiceTab({ bot, set }: { bot: Bot; set: (p: Partial<Bot>) => void }) {
  const { settings, updateSettings, toast } = useStore()
  const [voices, setVoices] = useState(localVoices)
  useEffect(() => onVoices(() => setVoices(localVoices())), [])
  const v = bot.voice
  const change = (p: Partial<Bot['voice']>) => set({ voice: { ...v, ...p } })
  const missing = v.name !== '' && !voices.some((x) => x.name === v.name)
  const times = (x: number) => `${x.toFixed(2)}×`
  return (
    <>
      <p className="notice">Voices come from Windows and work offline. StockChess never sends dialogue anywhere.</p>
      {!voices.length && <p className="notice">This computer has no offline voice installed. Add one in the Windows speech settings.</p>}
      <Field label="Speak aloud in matches" hint="For all bots; also in Settings"><Toggle label="Bot voices" value={settings.botVoices} onChange={(botVoices) => updateSettings({ botVoices })} /></Field>
      <Field label="This bot has a voice"><Toggle label="This bot has a voice" value={v.enabled} onChange={(enabled) => change({ enabled })} /></Field>
      <Field label="Voice" hint={missing ? `${v.name} is not installed here, so another voice is used` : undefined}><Select label="Voice" value={missing ? '' : v.name} onChange={(name) => change({ name })} options={[['', 'Automatic'], ...voices.map((x) => [x.name, x.name] as const)]} /></Field>
      <Field label="Pitch"><Slider label="Pitch" min={0.5} max={2} step={0.05} value={v.pitch} format={times} onChange={(pitch) => change({ pitch })} /></Field>
      <Field label="Speed"><Slider label="Speed" min={0.5} max={2} step={0.05} value={v.rate} format={times} onChange={(rate) => change({ rate })} /></Field>
      <Button onClick={() => { if (!say(Object.values(bot.dialogue).flat().find((l) => l.trim()) ?? `I am ${bot.name}. Good luck.`, { ...v, enabled: true }, settings)) toast('No voice could be played. Check the voice volume in Settings.', 'error') }}>Listen</Button>
    </>
  )
}
