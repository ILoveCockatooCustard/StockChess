import { useState } from 'react'
import { COACH_FILTERS, COACH_SORTS, selectCoaches, type CoachFilter, type CoachSort } from '@shared/library'
import { COACH_LINE_EVENTS, COACH_PERSONALITIES, COACH_SCHEMA_VERSION, coachSchema, newId, type Coach } from '@shared/schema'
import { allCoaches, api, errorText, isBuiltin, useStore } from '../store'
import { Avatar } from '../ui/art'
import { AvatarPicker, Button, Choice, Field, LibraryBar, LinesBox, percent, Select, Slider, Stage, Toggle } from '../ui/controls'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function CoachesScreen() {
  const { savedCoaches, go, info, saveCoach, remove, ask, toast, importFile } = useStore()
  const [view, setView] = useState({ query: '', filter: 'all' as CoachFilter, sort: 'default' as CoachSort })
  const all = allCoaches(savedCoaches)
  const coaches = selectCoaches(all, view, isBuiltin)
  const version = info?.version ?? 'unknown'
  const blank = (): Coach => coachSchema.parse({ schemaVersion: COACH_SCHEMA_VERSION, createdWith: version, id: newId('coach'), name: 'New Coach' })
  const exportCoach = async (c: Coach) => { try { if (await api.library.exportJson('coach', c)) toast(`${c.name} exported.`) } catch (e) { toast(errorText(e), 'error') } }
  return (
    <Stage title="Coaches" subtitle="Advice comes from a separate Stockfish and the rules of chess" actions={<><Button onClick={() => void importFile()}>Import</Button><Button kind="primary" onClick={() => go({ name: 'coach-editor', coach: blank() })}>New coach</Button></>}>
      <LibraryBar what="coaches" query={view.query} onQuery={(query) => setView({ ...view, query })} filter={view.filter} filters={COACH_FILTERS} onFilter={(filter) => setView({ ...view, filter })}
        sort={view.sort} sorts={COACH_SORTS} onSort={(sort) => setView({ ...view, sort })} shown={coaches.length} total={all.length} />
      {!coaches.length && <p className="notice">No coach matches. Try another word or filter.</p>}
      <div className="library">
        {coaches.map((c) => {
          const builtin = isBuiltin(c.id); const edited = builtin && savedCoaches.some((s) => s.id === c.id)
          return (
            <article key={c.id} className="lib-card">
              <Avatar src={c.avatar} />
              <div className="lib-text"><h3>{c.name}</h3><small>{cap(c.personality)} · {c.difficulty}{builtin ? (edited ? ' · built-in, edited' : ' · built-in') : ''}</small><p>{c.description}</p></div>
              <div className="lib-actions">
                <Button kind="small" onClick={() => go({ name: 'coach-editor', coach: c })}>Edit</Button>
                <Button kind="small" onClick={() => void saveCoach({ ...c, id: newId('coach'), name: `${c.name} copy`.slice(0, 40), createdWith: version })}>Duplicate</Button>
                <Button kind="small" onClick={() => void exportCoach(c)}>Export</Button>
                {edited && <Button kind="small" onClick={() => ask({ title: `Reset ${c.name}?`, text: 'Your changes will be moved to the trash folder.', yes: 'Reset', danger: true, run: () => void remove('coaches', c.id) })}>Reset</Button>}
                {!builtin && <Button kind="small" onClick={() => ask({ title: `Delete ${c.name}?`, text: 'The coach will be moved to the trash folder in your StockChess data.', yes: 'Delete', danger: true, run: () => void remove('coaches', c.id) })}>Delete</Button>}
              </div>
            </article>
          )
        })}
      </div>
    </Stage>
  )
}

const TABS = ['Identity', 'Teaching', 'Dialogue'] as const
const LINE_NAMES = { greeting: 'Match start', praise: 'Praise', criticism: 'Criticism', warning: 'Warning', win: 'Player wins', loss: 'Player loses' }

export function CoachEditor({ initial }: { initial: Coach }) {
  const { go, ask, saveCoach, toast } = useStore()
  const [c, setC] = useState(initial)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Identity')
  const set = (p: Partial<Coach>) => setC((x) => ({ ...x, ...p }))
  const leave = () => (c !== initial ? ask({ title: 'Discard changes?', text: 'This coach has unsaved changes.', yes: 'Discard', danger: true, run: () => go({ name: 'coaches' }) }) : go({ name: 'coaches' }))
  const save = async () => {
    const dialogue = Object.fromEntries(Object.entries(c.dialogue).map(([k, v]) => [k, v.filter((l) => l.trim())]).filter(([, v]) => v.length))
    const parsed = coachSchema.safeParse({ ...c, dialogue })
    if (!parsed.success) return toast(`${parsed.error.issues[0].path.join(' › ')}: ${parsed.error.issues[0].message}`, 'error')
    if (await saveCoach(parsed.data)) { toast(`${parsed.data.name} saved.`); go({ name: 'coaches' }) }
  }
  return (
    <Stage title={c.name || 'Unnamed coach'} subtitle="Coach creator" className="editor" onBack={leave} actions={<><Button onClick={leave} sfx="back">Cancel</Button><Button kind="primary" testId="save-coach" onClick={() => void save()}>Save coach</Button></>}>
      <div className="editor-side"><Avatar src={c.avatar} /><strong>{cap(c.personality)}</strong>
        <div className="tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div></div>
      <div className="editor-main">
        {tab === 'Identity' && <>
          <Field label="Name"><input type="text" aria-label="Coach name" maxLength={40} value={c.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Description"><textarea aria-label="Description" rows={2} maxLength={400} value={c.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Personality"><Select label="Personality" value={c.personality} onChange={(personality) => set({ personality })} options={COACH_PERSONALITIES.map((p) => [p, cap(p)] as const)} /></Field>
          <Field label="Avatar"><AvatarPicker value={c.avatar} onChange={(avatar) => set({ avatar })} /></Field>
        </>}
        {tab === 'Teaching' && <>
          <Field label="Teaching level" hint="Beginner names the move; advanced only hints"><Choice label="Teaching level" value={c.difficulty} onChange={(difficulty) => set({ difficulty })} options={[['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']]} /></Field>
          <Field label="Strictness" hint="Strict coaches comment on smaller errors"><Slider label="Strictness" value={c.strictness} min={0} max={100} onChange={(strictness) => set({ strictness })} /></Field>
          <Field label="Humour"><Slider label="Humour" value={c.humour} min={0} max={100} onChange={(humour) => set({ humour })} /></Field>
          <Field label="Advice frequency"><Slider label="Advice frequency" value={c.frequency} min={0} max={100} format={percent} onChange={(frequency) => set({ frequency })} /></Field>
          <Field label="Suggest good moves"><Toggle label="Suggest good moves" value={c.suggestBestMoves} onChange={(suggestBestMoves) => set({ suggestBestMoves })} /></Field>
          <Field label="Warn about hanging pieces"><Toggle label="Warn about hanging pieces" value={c.warnHanging} onChange={(warnHanging) => set({ warnHanging })} /></Field>
          <Field label="Warn about checkmate threats"><Toggle label="Warn about checkmate threats" value={c.warnMate} onChange={(warnMate) => set({ warnMate })} /></Field>
          <Field label="Explain mistakes"><Toggle label="Explain mistakes" value={c.explainMistakes} onChange={(explainMistakes) => set({ explainMistakes })} /></Field>
        </>}
        {tab === 'Dialogue' && <><p className="notice">One line per row. These replace the {c.personality} lines; the chess facts are always added after them.</p>
          <div className="dialogue-grid">{COACH_LINE_EVENTS.map((e) => <label key={e}>{LINE_NAMES[e]}<LinesBox label={LINE_NAMES[e]} value={c.dialogue[e] ?? []} onChange={(v) => set({ dialogue: { ...c.dialogue, [e]: v } })} /></label>)}</div></>}
      </div>
    </Stage>
  )
}
