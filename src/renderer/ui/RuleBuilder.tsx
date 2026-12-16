// No-code editor for dynamic abilities: WHEN … IF … THEN … FOR …
import { useState, type ReactNode } from 'react'
import {
  ABILITY_EFFECTS, ABILITY_SOUNDS, ACTION_TYPES, CONDITION_METRICS, PERSONALITIES, TRIGGER_TYPES, newId, ruleSchema,
  type AbilityRule, type Action, type ActionType, type Condition, type Duration, type Trigger, type TriggerType
} from '@shared/schema'
import { audio } from '../game/audio'
import { AvatarPicker, Button, ColourBox, NumberBox, Select, Toggle } from './controls'
import { EffectLayer } from './hud'

/** [label, number label, default, min, max] */
const TRIGGERS: Record<TriggerType, { label: string; n?: [string, number, number, number]; by?: boolean; piece?: boolean }> = {
  matchStart: { label: 'the match starts' }, playerChecks: { label: 'the player gives check' }, botChecks: { label: 'the bot gives check' },
  playerCaptures: { label: 'the player captures a piece' }, botCaptures: { label: 'the bot captures a piece' },
  pieceCaptured: { label: 'a particular piece is captured', by: true, piece: true },
  playerLosesQueen: { label: 'the player loses their queen' }, botLosesQueen: { label: 'the bot loses its queen' },
  promotion: { label: 'a pawn promotes', by: true }, castling: { label: 'someone castles', by: true },
  playerBlunder: { label: 'the player blunders' }, playerMistake: { label: 'the player makes a mistake or blunder' }, playerExcellent: { label: 'the player makes an excellent move' },
  playerStreak: { label: 'the player makes good moves in a row', n: ['moves', 3, 1, 50] }, moveNumber: { label: 'a move number is reached', n: ['move', 10, 1, 300] },
  botWinning: { label: 'the bot starts winning', n: ['centipawns ahead', 200, 1, 5000] }, botLosing: { label: 'the bot starts losing', n: ['centipawns behind', 200, 1, 5000] },
  evalSwing: { label: 'the evaluation swings', n: ['centipawns', 200, 10, 5000] }, playerLowTime: { label: 'the player runs low on time', n: ['seconds left', 30, 1, 3600] },
  botLowTime: { label: 'the bot runs low on time', n: ['seconds left', 30, 1, 3600] }, playerHint: { label: 'the player uses a hint' },
  everyTurns: { label: 'a number of turns passes', n: ['turns', 5, 1, 200] }
}
const METRICS: Record<Condition['metric'], string> = {
  botElo: 'bot Elo', evaluation: 'bot evaluation (centipawns)', moveNumber: 'move number', botTime: 'bot time (seconds)', playerTime: 'player time (seconds)',
  materialBalance: 'bot material lead (points)', hintsUsed: 'hints used', playerStreak: 'player good-move streak', activeAbilities: 'active abilities'
}
const ACTIONS: Record<ActionType, { label: string; value?: [string, number, number, number] }> = {
  increaseElo: { label: 'increase Elo', value: ['Elo', 200, 1, 3000] }, decreaseElo: { label: 'decrease Elo', value: ['Elo', 200, 1, 3000] }, setElo: { label: 'set Elo', value: ['Elo', 1500, 100, 3190] },
  unrestricted: { label: 'unleash unrestricted Stockfish' }, increaseBlunder: { label: 'increase blunder chance', value: ['%', 20, 1, 100] }, decreaseBlunder: { label: 'decrease blunder chance', value: ['%', 20, 1, 100] },
  disableBlunders: { label: 'disable deliberate blunders' }, setAggressiveness: { label: 'set aggressiveness', value: ['of 100', 90, 0, 100] }, setThinkTime: { label: 'set thinking time', value: ['ms per move', 2000, 50, 60000] },
  activateAbility: { label: 'activate another ability' }, setPersonality: { label: 'change personality' }, say: { label: 'say' }, setAvatar: { label: 'change avatar' }, reset: { label: 'reset all active effects' }
}
const SOUND_NAMES: Record<(typeof ABILITY_SOUNDS)[number], string> = { auto: 'automatic', none: 'silent', power: 'power surge', dark: 'dark chord', horn: 'war horn', thunder: 'thunder', shatter: 'shattering glass', chime: 'chimes', roar: 'roar' }
const EFFECT_NAMES: Record<(typeof ABILITY_EFFECTS)[number], string> = { auto: 'automatic', none: 'none', flash: 'flash', shockwave: 'shockwave', embers: 'embers', frost: 'frost', lightning: 'lightning', shake: 'shaking board' }
const opts = <K extends string>(keys: readonly K[], label: (k: K) => string) => keys.map((k) => [k, label(k)] as const)

function TriggerEditor({ value, onChange, label }: { value: Trigger; onChange: (t: Trigger) => void; label: string }) {
  const spec = TRIGGERS[value.type]
  return (
    <>
      <Select label={label} value={value.type} options={opts(TRIGGER_TYPES, (t) => TRIGGERS[t].label)}
        onChange={(type) => onChange({ type, ...(TRIGGERS[type].n ? { n: TRIGGERS[type].n[1] } : {}), ...(TRIGGERS[type].by ? { by: 'any' as const } : {}), ...(TRIGGERS[type].piece ? { piece: 'q' as const } : {}) })} />
      {spec.piece && <Select label="Piece" value={value.piece ?? 'q'} onChange={(piece) => onChange({ ...value, piece })} options={[['p', 'pawn'], ['n', 'knight'], ['b', 'bishop'], ['r', 'rook'], ['q', 'queen']]} />}
      {spec.by && <Select label="Whose" value={value.by ?? 'any'} onChange={(by) => onChange({ ...value, by })} options={[['any', 'either side'], ['player', 'player'], ['bot', 'bot']]} />}
      {spec.n && <><NumberBox label={spec.n[0]} value={value.n ?? spec.n[1]} min={spec.n[2]} max={spec.n[3]} onChange={(n) => onChange({ ...value, n })} /><span className="unit">{spec.n[0]}</span></>}
    </>
  )
}

const newAction = (type: ActionType, others: AbilityRule[]): Action => ({
  type, ...(ACTIONS[type].value ? { value: ACTIONS[type].value[1] } : {}),
  ...(type === 'say' ? { text: '' } : {}), ...(type === 'setPersonality' ? { personality: 'aggressive' as const } : {}),
  ...(type === 'setAvatar' ? { avatar: 'builtin:dragon' } : {}), ...(type === 'activateAbility' && others[0] ? { ruleId: others[0].id } : {})
})

const Block = ({ word, children }: { word: string; children: ReactNode }) => <div className={`block block-${word.toLowerCase()}`}><b>{word}</b><div>{children}</div></div>

export const describeAction = (a: Action): string => `${ACTIONS[a.type].label}${a.value !== undefined ? ` ${a.value}` : ''}`

export function describeRule(r: AbilityRule): string {
  const t = TRIGGERS[r.trigger.type]; const n = r.trigger.n
  const acts = r.actions.map(describeAction).join(', ')
  const d = r.duration
  const dur = d.type === 'nextMove' ? 'next move' : d.type === 'turns' ? `${d.n} turns` : d.type === 'seconds' ? `${d.n} seconds` : d.type === 'untilEvent' ? `until ${TRIGGERS[d.trigger.type].label}` : 'rest of match'
  return `When ${t.label}${t.n && n !== undefined ? ` (${n} ${t.n[0]})` : ''}: ${acts} — ${dur}`
}

export function RuleBuilder({ rules, onChange }: { rules: AbilityRule[]; onChange: (r: AbilityRule[]) => void }) {
  const [open, setOpen] = useState<string | null>(rules[0]?.id ?? null)
  const [preview, setPreview] = useState(0)
  const update = (id: string, p: Partial<AbilityRule>) => onChange(rules.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const add = () => {
    const r = ruleSchema.parse({ id: newId('rule'), name: `Ability ${rules.length + 1}`, trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 200 }] })
    onChange([...rules, r]); setOpen(r.id)
  }
  return (
    <div className="rules">
      {rules.length === 0 && <p className="notice">Abilities change how this bot really plays during a match. Add the first one.</p>}
      {rules.map((r) => {
        const others = rules.filter((x) => x.id !== r.id)
        const set = (p: Partial<AbilityRule>) => update(r.id, p)
        const setAction = (i: number, a: Action) => set({ actions: r.actions.map((x, j) => (j === i ? a : x)) })
        const setCond = (i: number, c: Condition) => set({ conditions: r.conditions.map((x, j) => (j === i ? c : x)) })
        return (
          <article key={r.id} className={`rule ${r.enabled ? '' : 'off'} ${open === r.id ? 'open' : ''}`} data-testid="rule">
            <header>
              <button className="rule-title" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}><strong>{r.name || 'Ability'}</strong><small>{describeRule(r)}</small></button>
              <Toggle label={`Enable ${r.name}`} value={r.enabled} onChange={(enabled) => set({ enabled })} />
            </header>
            {open === r.id && (
              <div className="rule-body">
                <label className="inline">Name <input type="text" maxLength={60} value={r.name} onChange={(e) => set({ name: e.target.value })} /></label>
                <Block word="WHEN"><div className="line"><TriggerEditor label="Event" value={r.trigger} onChange={(trigger) => set({ trigger })} /></div></Block>
                <Block word="IF">
                  {r.conditions.length === 0 && <div className="line muted">No condition: always</div>}
                  {r.conditions.map((c, i) => (
                    <div className="line" key={i}>
                      {i > 0 && <button className="joiner" title="Switch between AND and OR" onClick={() => set({ conditionMode: r.conditionMode === 'AND' ? 'OR' : 'AND' })}>{r.conditionMode}</button>}
                      <Select label="Condition" value={c.metric} options={opts(CONDITION_METRICS, (m) => METRICS[m])} onChange={(metric) => setCond(i, { ...c, metric })} />
                      <Select label="Comparison" value={c.op} options={(['<', '<=', '=', '>=', '>'] as const).map((o) => [o, { '<': 'below', '<=': 'at most', '=': 'exactly', '>=': 'at least', '>': 'above' }[o]] as const)} onChange={(op) => setCond(i, { ...c, op })} />
                      <NumberBox label="Value" value={c.value} min={-10000} max={10000} onChange={(value) => setCond(i, { ...c, value })} />
                      <button className="x" aria-label="Remove condition" onClick={() => set({ conditions: r.conditions.filter((_, j) => j !== i) })}>×</button>
                    </div>
                  ))}
                  {r.conditions.length < 10 && <Button kind="small" onClick={() => set({ conditions: [...r.conditions, { metric: 'moveNumber', op: '>=', value: 10 }] })}>Add condition</Button>}
                </Block>
                <Block word="THEN">
                  {r.actions.map((a, i) => {
                    const v = ACTIONS[a.type].value
                    return (
                      <div className="line" key={i}>
                        <Select label="Action" value={a.type} options={opts(ACTION_TYPES, (t) => ACTIONS[t].label)} onChange={(type) => setAction(i, newAction(type, others))} />
                        {v && <><NumberBox label={v[0]} value={a.value ?? v[1]} min={v[2]} max={v[3]} onChange={(value) => setAction(i, { ...a, value })} /><span className="unit">{v[0]}</span></>}
                        {a.type === 'say' && <input type="text" aria-label="Line" maxLength={200} placeholder="What should it say?" value={a.text ?? ''} onChange={(e) => setAction(i, { ...a, text: e.target.value })} />}
                        {a.type === 'setPersonality' && <Select label="Personality" value={a.personality ?? 'aggressive'} options={opts(PERSONALITIES, (p) => p)} onChange={(personality) => setAction(i, { ...a, personality })} />}
                        {a.type === 'activateAbility' && (others.length ? <Select label="Ability" value={a.ruleId ?? ''} options={[['', 'choose…'], ...others.map((o) => [o.id, o.name] as const)]} onChange={(id) => setAction(i, { ...a, ruleId: id || undefined })} /> : <span className="unit">add another ability first</span>)}
                        {a.type === 'setAvatar' && <AvatarPicker value={a.avatar ?? ''} onChange={(avatar) => setAction(i, { ...a, avatar })} />}
                        {r.actions.length > 1 && <button className="x" aria-label="Remove action" onClick={() => set({ actions: r.actions.filter((_, j) => j !== i) })}>×</button>}
                      </div>
                    )
                  })}
                  {r.actions.length < 10 && <Button kind="small" onClick={() => set({ actions: [...r.actions, newAction('say', others)] })}>Add action</Button>}
                </Block>
                <Block word="FOR"><div className="line"><DurationEditor value={r.duration} onChange={(duration) => set({ duration })} /></div></Block>
                <div className="rule-extra">
                  <label>Cooldown (turns)<NumberBox label="Cooldown" value={r.cooldown} min={0} max={500} onChange={(cooldown) => set({ cooldown })} /></label>
                  <label>Limit (0 = none)<NumberBox label="Activation limit" value={r.maxActivations} min={0} max={1000} onChange={(maxActivations) => set({ maxActivations })} /></label>
                  <label title="Higher priority activates first and has the last word">Priority<NumberBox label="Priority" value={r.priority} min={0} max={100} onChange={(priority) => set({ priority })} /></label>
                  <label>If already active<Select label="Stacking" value={r.stacking} onChange={(stacking) => set({ stacking })} options={[['stack', 'stack another'], ['refresh', 'restart timer'], ['ignore', 'do nothing']]} /></label>
                  <label>Cinematic<Select label="Cinematic" value={r.cinematic} onChange={(cinematic) => set({ cinematic })} options={[['none', 'banner'], ['awakening', 'awakening']]} /></label>
                </div>
                <div className="rule-extra activation-style">
                  <label>Sound<Select label="Activation sound" value={r.sound} onChange={(sound) => { set({ sound }); audio.playAbility(sound, true) }} options={opts(ABILITY_SOUNDS, (s) => SOUND_NAMES[s])} /></label>
                  <label>Visual effect<Select label="Activation effect" value={r.effect} onChange={(effect) => { set({ effect }); setPreview((n) => n + 1) }} options={opts(ABILITY_EFFECTS, (s) => EFFECT_NAMES[s])} /></label>
                  <label>Colour<Select label="Colour mode" value={r.colour ? 'own' : ''} onChange={(v) => set({ colour: v ? '#8a5cff' : '' })} options={[['', 'automatic'], ['own', 'own colour']]} /></label>
                  {r.colour && <ColourBox label="Effect colour" value={r.colour} onChange={(colour) => set({ colour })} />}
                  <div className="fx-preview"><Button kind="small" onClick={() => { audio.playAbility(r.sound, true); setPreview((n) => n + 1) }}>Preview</Button>
                    {preview > 0 && <EffectLayer key={preview} effect={r.effect === 'auto' ? 'shockwave' : r.effect} colour={r.colour || '#2ed39a'} />}</div>
                </div>
                <div className="row end">
                  <Button kind="small" onClick={() => { const c = { ...r, id: newId('rule'), name: `${r.name} copy`.slice(0, 60) }; onChange([...rules, c]); setOpen(c.id) }}>Duplicate</Button>
                  <Button kind="small" onClick={() => onChange(others.map((o) => ({ ...o, actions: o.actions.map((a) => (a.ruleId === r.id ? { ...a, ruleId: undefined } : a)) })))}>Delete ability</Button>
                </div>
              </div>
            )}
          </article>
        )
      })}
      {rules.length < 40 && <Button kind="primary" testId="add-rule" onClick={add}>Add ability</Button>}
    </div>
  )
}

function DurationEditor({ value, onChange }: { value: Duration; onChange: (d: Duration) => void }) {
  const make = (type: Duration['type']): Duration =>
    type === 'turns' ? { type, n: 5 } : type === 'seconds' ? { type, n: 30 } : type === 'untilEvent' ? { type, trigger: { type: 'playerChecks' } } : { type }
  return (
    <>
      <Select label="Duration" value={value.type} onChange={(t) => onChange(make(t))} options={[['permanent', 'the rest of the match'], ['nextMove', 'the next move only'], ['turns', 'a number of turns'], ['seconds', 'a number of seconds'], ['untilEvent', 'until an event']]} />
      {(value.type === 'turns' || value.type === 'seconds') && <><NumberBox label="Length" value={value.n} min={1} max={value.type === 'turns' ? 500 : 36000} onChange={(n) => onChange({ ...value, n })} /><span className="unit">{value.type}</span></>}
      {value.type === 'untilEvent' && <TriggerEditor label="Until" value={value.trigger} onChange={(trigger) => onChange({ type: 'untilEvent', trigger })} />}
    </>
  )
}
