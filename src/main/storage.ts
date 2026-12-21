// Local persistence. One JSON file per bot/coach/match so damage stays contained.
//  - writes are atomic (temp file + rename)
//  - unreadable files are moved to quarantine/, never deleted
//  - older formats are copied to backups/ before being migrated
//  - files from a newer StockChess are left untouched
//  - deleted items go to trash/
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { prunable } from '@shared/library'
import { parseBot, parseCoach, parseMatch, parseUnfinished, type ParseResult } from '@shared/migrations'
import {
  DEFAULT_SETTINGS, SAVE_SCHEMA_VERSION, idSchema, settingsSchema,
  type Bot, type Coach, type MatchRecord, type Settings, type Unfinished
} from '@shared/schema'

export interface Collections { bots: Bot; coaches: Coach; matches: MatchRecord }
export type CollectionName = keyof Collections
export const COLLECTIONS: CollectionName[] = ['bots', 'coaches', 'matches']

const PARSERS: { [K in CollectionName]: (raw: unknown) => ParseResult<Collections[K]> } = { bots: parseBot, coaches: parseCoach, matches: parseMatch }
const MAX_FILE = 5 * 1024 * 1024
/** Deleted matches stay recoverable this long. Deleted bots and coaches are never removed. */
const TRASH_MATCH_DAYS = 30

export class Storage {
  /** Problems worth telling the player about. */
  readonly warnings: string[] = []

  constructor(private readonly root: string, private readonly log: (m: string) => void = () => {}) {
    for (const d of [...COLLECTIONS, 'quarantine', 'backups', 'trash']) mkdirSync(path.join(root, d), { recursive: true })
  }

  private stamp(): string { return new Date().toISOString().replace(/[:.]/g, '-') }

  private writeJson(file: string, data: unknown): void {
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', flush: true })
    renameSync(tmp, file)
  }

  private quarantine(file: string, why: string): void {
    const target = path.join(this.root, 'quarantine', `${this.stamp()}-${path.basename(file)}`)
    renameSync(file, target)
    this.log(`quarantined ${file}: ${why}`)
    this.warnings.push(`${path.basename(file)} could not be read and was moved to the quarantine folder.`)
  }

  list<K extends CollectionName>(name: K): Collections[K][] {
    const dir = path.join(this.root, name)
    const out: Collections[K][] = []
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const file = path.join(dir, f)
      let raw: unknown
      try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { this.quarantine(file, String(e)); continue }
      const parsed = PARSERS[name](raw)
      if (!parsed.ok) {
        if (parsed.reason === 'future') {
          this.warnings.push(`${f} was made by a newer StockChess. It was left untouched.`)
          this.log(`${f}: ${parsed.error}`)
        } else this.quarantine(file, parsed.error)
        continue
      }
      if (parsed.migratedFrom !== undefined) {
        copyFileSync(file, path.join(this.root, 'backups', `${this.stamp()}-v${parsed.migratedFrom}-${f}`))
        this.writeJson(file, parsed.value)
        this.log(`migrated ${f} from format ${parsed.migratedFrom}`)
      }
      out.push(parsed.value)
    }
    return out
  }

  save<K extends CollectionName>(name: K, item: unknown): Collections[K] {
    const parsed = PARSERS[name](item)
    if (!parsed.ok) throw new Error(parsed.error)
    if ('updatedAt' in parsed.value) parsed.value.updatedAt = new Date().toISOString()
    const file = this.fileFor(name, parsed.value.id)
    // Never overwrite something written by a newer version.
    if (existsSync(file)) {
      let existing: unknown = null
      try { existing = JSON.parse(readFileSync(file, 'utf8')) } catch { this.quarantine(file, 'unreadable before overwrite') }
      if (existing) { const e = PARSERS[name](existing); if (!e.ok && e.reason === 'future') throw new Error(e.error) }
    }
    this.writeJson(file, parsed.value)
    return parsed.value
  }

  remove(name: CollectionName, id: string): void {
    const file = this.fileFor(name, id)
    if (existsSync(file)) renameSync(file, path.join(this.root, 'trash', `${this.stamp()}-${name}-${id}.json`))
  }

  /** Enforces the history limits. Removed for good: moving them to the trash would not save space. */
  pruneMatches(ids: string[]): void {
    let removed = 0
    for (const id of ids) {
      const file = this.fileFor('matches', id)
      if (!existsSync(file)) continue
      // Checked here too: imported, kept and unfinished matches and old bot battles are never removed.
      let parsed: ParseResult<MatchRecord>
      try { parsed = parseMatch(JSON.parse(readFileSync(file, 'utf8'))) } catch { continue }
      if (!parsed.ok || !prunable(parsed.value)) continue
      unlinkSync(file); removed++
    }
    if (removed) this.log(`history limit: removed ${removed} old matches`)
  }

  /** Empties matches, and only matches, that were deleted more than 30 days ago. */
  cleanTrash(now = Date.now()): void {
    const dir = path.join(this.root, 'trash')
    for (const f of readdirSync(dir)) {
      const t = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-\d+Z-(?:matches-|unfinished)/.exec(f)
      if (t && now - Date.parse(`${t[1]}T${t[2]}:${t[3]}:${t[4]}Z`) > TRASH_MATCH_DAYS * 86_400_000) unlinkSync(path.join(dir, f))
    }
  }

  private fileFor(name: CollectionName, id: string): string {
    return path.join(this.root, name, `${idSchema.parse(id)}.json`)
  }

  // ---------- single documents ----------
  private readDoc<T>(file: string, parse: (raw: unknown) => T, fallback: T): T {
    const full = path.join(this.root, file)
    if (!existsSync(full)) return fallback
    try { return parse(JSON.parse(readFileSync(full, 'utf8'))) } catch (e) { this.quarantine(full, String(e)); return fallback }
  }

  settings(): Settings {
    return this.readDoc('settings.json', (raw) => {
      const doc = raw as { schemaVersion?: number; settings?: Record<string, unknown> }
      if (typeof doc.settings !== 'object' || doc.settings === null) throw new Error('not a settings file')
      // Field-by-field recovery: one bad value must not reset everything.
      const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
      for (const [k, schema] of Object.entries(settingsSchema.shape)) {
        const r = schema.safeParse(doc.settings[k])
        if (r.success) out[k] = r.data
      }
      return settingsSchema.parse(out)
    }, DEFAULT_SETTINGS)
  }
  saveSettings(s: unknown): Settings {
    const settings = settingsSchema.parse(s)
    this.writeJson(path.join(this.root, 'settings.json'), { schemaVersion: SAVE_SCHEMA_VERSION, settings })
    return settings
  }

  // leaderboard.json held bot battle results until 0.4.0 removed bot battles. It is no longer
  // read or written, so it stays exactly as the player left it.

  // ---------- unfinished match ----------
  private get unfinishedFile(): string { return path.join(this.root, 'unfinished.json') }
  unfinished(): Unfinished | null {
    const file = this.unfinishedFile
    if (!existsSync(file)) return null
    let raw: unknown
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { this.quarantine(file, String(e)); return null }
    const parsed = parseUnfinished(raw)
    if (parsed.ok) return parsed.value
    if (parsed.reason === 'future') this.warnings.push('Your unfinished match was saved by a newer StockChess. It was left untouched.')
    else this.quarantine(file, parsed.error)
    return null
  }
  saveUnfinished(u: unknown): void {
    const parsed = parseUnfinished(u)
    if (!parsed.ok) throw new Error(parsed.error)
    if (existsSync(this.unfinishedFile)) {
      let old: unknown = null
      try { old = JSON.parse(readFileSync(this.unfinishedFile, 'utf8')) } catch { /* replaced below */ }
      const e = old === null ? null : parseUnfinished(old)
      // Keep a newer version's match instead of replacing it.
      if (e && !e.ok && e.reason === 'future') renameSync(this.unfinishedFile, path.join(this.root, 'backups', `${this.stamp()}-unfinished.json`))
    }
    this.writeJson(this.unfinishedFile, parsed.value)
  }
  clearUnfinished(): void {
    if (existsSync(this.unfinishedFile)) renameSync(this.unfinishedFile, path.join(this.root, 'trash', `${this.stamp()}-unfinished.json`))
  }

  static readImport(file: string, size: number): unknown {
    if (size > MAX_FILE) throw new Error('This file is too large.')
    try { return JSON.parse(readFileSync(file, 'utf8')) } catch { throw new Error('This file is not valid JSON.') }
  }
}
