import { useEffect, type ReactNode } from 'react'
import { BUILTIN_AVATARS } from '@shared/schema'
import { audio, type Sfx } from '../game/audio'
import { api, errorText, useStore } from '../store'
import { Avatar } from './art'

export function Button({ children, onClick, kind = 'plain', disabled, title, sfx = 'click', testId }: {
  children: ReactNode; onClick: () => void; kind?: 'plain' | 'primary' | 'danger' | 'ghost' | 'small'; disabled?: boolean; title?: string; sfx?: Sfx; testId?: string
}) {
  return (
    <button className={`btn btn-${kind}`} disabled={disabled} title={title} data-testid={testId}
      onPointerEnter={() => !disabled && audio.play('hover')} onClick={() => { audio.play(sfx); onClick() }}>{children}</button>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="field"><div className="field-label">{label}{hint && <small>{hint}</small>}</div><div className="field-control">{children}</div></div>
}

export function Slider({ value, onChange, min, max, step = 1, format, label }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string; label: string
}) {
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min || 1)) * 100}%` } as React.CSSProperties} />
      <output>{format ? format(value) : value}</output>
    </div>
  )
}
export const plural = (n: number, one: string, many = one + 's'): string => n + ' ' + (n === 1 ? one : many)
export const percent = (v: number) => `${v}%`

export function Choice<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string
}) {
  return (
    <div className="choice" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => { audio.play('click'); onChange(v) }}>{text}</button>
      ))}
    </div>
  )
}

export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button role="switch" aria-checked={value} aria-label={label} disabled={disabled} className={`toggle ${value ? 'on' : ''}`} onClick={() => { audio.play('click'); onChange(!value) }}><span /></button>
}

export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
}

export function ColourBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <label className="colour"><input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /><span>{label}</span></label>
}

export function NumberBox({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) {
  return <input type="number" className="number" aria-label={label} value={value} min={min} max={max}
    onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, Math.round(v)))) }} />
}

/** One line of dialogue per row of text. */
export function LinesBox({ value, onChange, label, placeholder }: { value: string[]; onChange: (v: string[]) => void; label: string; placeholder?: string }) {
  return <textarea aria-label={label} rows={2} placeholder={placeholder} value={value.join('\n')} onChange={(e) => onChange(e.target.value.split('\n').slice(0, 20).map((l) => l.slice(0, 200)))} />
}

/** Search box with a filter and a sort order, shared by the library screens. */
export function LibraryBar<F extends string, S extends string>({ what, query, onQuery, filter, filters, onFilter, sort, sorts, onSort, shown, total }: {
  what: string; query: string; onQuery: (q: string) => void; filter: F; filters: readonly (readonly [F, string])[]; onFilter: (f: F) => void
  sort: S; sorts: readonly (readonly [S, string])[]; onSort: (s: S) => void; shown: number; total: number
}) {
  return (
    <div className="library-bar">
      <input type="search" aria-label={`Search ${what}`} placeholder={`Search ${what}`} value={query} onChange={(e) => onQuery(e.target.value)} />
      <Select label="Filter" value={filter} options={filters} onChange={onFilter} /><Select label="Sort" value={sort} options={sorts} onChange={onSort} />
      <small role="status">{shown === total ? `${total} ${what}` : `${shown} of ${total} ${what}`}</small>
    </div>
  )
}

/** Shared frame for every screen except the menu and the game. */
export function Stage({ title, subtitle, actions, children, onBack, className = '' }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode; onBack?: () => void; className?: string }) {
  const go = useStore((s) => s.go)
  const back = onBack ?? (() => go({ name: 'menu' }))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-veil') && !(e.target as HTMLElement).matches?.('input,textarea,select')) { audio.play('back'); back() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section className={`stage ${className}`}>
      <header className="stage-head">
        <button className="back" aria-label="Back" onPointerEnter={() => audio.play('hover')} onClick={() => { audio.play('back'); back() }}><svg viewBox="0 0 24 24"><path d="M15 4L7 12L15 20" /></svg></button>
        <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        <div className="stage-actions">{actions}</div>
      </header>
      <div className="stage-body">{children}</div>
    </section>
  )
}

export function Modal({ children, onClose, className = '' }: { children: ReactNode; onClose?: () => void; className?: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return <div className="modal-veil" onClick={onClose}><div className={`modal ${className}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>{children}</div></div>
}

export function Overlays() {
  const { toasts, confirm, ask } = useStore()
  return (
    <>
      <div className="toasts" role="status">{toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.text}</div>)}</div>
      {confirm && (
        <Modal onClose={() => ask(null)}>
          <h2>{confirm.title}</h2><p>{confirm.text}</p>
          <div className="row end"><Button onClick={() => ask(null)} sfx="back">Cancel</Button>{confirm.other && <Button kind="primary" testId="confirm-other" onClick={() => { const { run } = confirm.other!; ask(null); run() }}>{confirm.other.label}</Button>}<Button kind={confirm.danger ? 'danger' : 'primary'} testId="confirm-yes" onClick={() => { ask(null); confirm.run() }}>{confirm.yes}</Button></div>
        </Modal>
      )}
    </>
  )
}

export function AvatarPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const toast = useStore((s) => s.toast)
  const upload = async () => {
    try { const img = await api.library.pickImage(); if (img) onChange(img) } catch (e) { toast(errorText(e), 'error') }
  }
  return (
    <div className="avatar-picker">
      {BUILTIN_AVATARS.map((a) => (
        <button key={a} className={value === `builtin:${a}` ? 'on' : ''} aria-label={`Avatar ${a}`} onClick={() => { audio.play('click'); onChange(`builtin:${a}`) }}><Avatar src={`builtin:${a}`} /></button>
      ))}
      <button className={`upload ${value.startsWith('data:') ? 'on' : ''}`} onClick={() => void upload()}>{value.startsWith('data:') ? <Avatar src={value} /> : <span>Upload image</span>}</button>
    </div>
  )
}
