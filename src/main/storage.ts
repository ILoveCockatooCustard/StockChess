// Local persistence. One JSON file per bot/coach/match so damage stays contained.
//  - writes are atomic (temp file + rename)
//  - unreadable files are moved to quarantine/, never deleted
//  - older formats are copied to backups/ before being migrated
//  - files from a newer StockChess are left untouched
//  - deleted items go to trash/
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseBot, parseCoach, parseMatch, type ParseResult } from '@shared/migrations'
import {
  DEFAULT_SETTINGS, SAVE_SCHEMA_VERSION, idSchema, leaderboardSchema, settingsSchema,
  type Bot, type Coach, type Leaderboard, type MatchRecord, type Settings
} from '@shared/schema'

export interface Collections { bots: Bot; coaches: Coach; matches: MatchRecord }
export type CollectionName = keyof Collections
export const COLLECTIONS: CollectionName[] = ['bots', 'coaches', 'matches']

const PARSERS: { [K in CollectionName]: (raw: unknown) => ParseResult<Collections[K]> } = { bots: parseBot, coaches: parseCoach, matches: parseMatch }
const MAX_FILE = 5 * 1024 * 1024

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

  leaderboard(): Leaderboard {
    return this.readDoc('leaderboard.json', (raw) => leaderboardSchema.parse((raw as { bots: unknown }).bots), {})
  }
  saveLeaderboard(l: unknown): void {
    this.writeJson(path.join(this.root, 'leaderboard.json'), { schemaVersion: SAVE_SCHEMA_VERSION, bots: leaderboardSchema.parse(l) })
  }

  static readImport(file: string, size: number): unknown {
    if (size > MAX_FILE) throw new Error('This file is too large.')
    try { return JSON.parse(readFileSync(file, 'utf8')) } catch { throw new Error('This file is not valid JSON.') }
  }
}
