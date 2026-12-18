// Forward migrations. Each entry upgrades a document from version N to N+1.
// Never mutate input and never drop user data that cannot be represented.
import type { ZodType } from 'zod'
import {
  BOT_SCHEMA_VERSION, COACH_SCHEMA_VERSION, SAVE_SCHEMA_VERSION,
  botSchema, coachSchema, matchSchema, newId, unfinishedSchema, type Bot, type Coach, type MatchRecord, type Unfinished
} from './schema'

type Doc = Record<string, unknown>
type Migration = (doc: Doc) => Doc

const rename = (doc: Doc, from: string, to: string): Doc => {
  if (!(from in doc) || to in doc) return doc
  const { [from]: value, ...rest } = doc
  return { ...rest, [to]: value }
}

const stamp = (schemaVersion: number): Migration => (d) => ({ ...d, schemaVersion })

/**
 * v0 = hand-written or pre-release files without a schemaVersion.
 * v2 adds voices, ability sounds and effects, edit dates and kept matches. All are
 * optional, so v1 files only need the new number; the schema fills in the defaults.
 * v3 adds classic bots. Existing bots stay ability bots, except the built-in Stockfish
 * Unleashed, which never had abilities and is now a classic bot.
 */
const botMigrations: Record<number, Migration> = {
  0: (d) => ({ ...rename(rename(d, 'elo', 'startingElo'), 'rules', 'abilities'), schemaVersion: 1 }),
  1: stamp(2),
  2: (d) => ({ ...d, schemaVersion: 3, ...(d.id === 'stockfish-unleashed' && !(Array.isArray(d.abilities) && d.abilities.length) ? { classic: true } : {}) })
}
const coachMigrations: Record<number, Migration> = { 0: stamp(1), 1: stamp(2) }
/** Save v3 only adds review classes and an optional field, so older files need the new number. */
const matchMigrations: Record<number, Migration> = { 0: stamp(1), 1: stamp(2), 2: stamp(3) }
const unfinishedMigrations: Record<number, Migration> = { 2: stamp(3) }

export type ParseResult<T> =
  | { ok: true; value: T; migratedFrom?: number }
  | { ok: false; error: string; reason: 'future' | 'invalid' }

function parseVersioned<T>(
  raw: unknown, current: number, migrations: Record<number, Migration>, schema: ZodType<T>, label: string
): ParseResult<T> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return { ok: false, reason: 'invalid', error: `This is not a ${label} file.` }
  let doc = raw as Doc
  const from = doc.schemaVersion === undefined ? 0 : doc.schemaVersion
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 0)
    return { ok: false, reason: 'invalid', error: 'The schemaVersion field is invalid.' }
  if (from > current)
    return {
      ok: false, reason: 'future',
      error: `This ${label} uses format version ${from}, but this version of StockChess only supports up to ${current}. Update StockChess to use it.`
    }
  for (let v = from; v < current; v++) {
    const step = migrations[v]
    if (!step) return { ok: false, reason: 'invalid', error: `No migration from ${label} format version ${v}.` }
    doc = step(doc)
  }
  if (doc.id === undefined) doc = { ...doc, id: newId(label) }
  const parsed = schema.safeParse(doc)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, reason: 'invalid', error: `Invalid ${label}: ${issue.path.join('.') || 'file'} — ${issue.message}` }
  }
  return { ok: true, value: parsed.data, ...(from < current ? { migratedFrom: from } : {}) }
}

export const parseBot = (raw: unknown): ParseResult<Bot> =>
  parseVersioned(raw, BOT_SCHEMA_VERSION, botMigrations, botSchema as ZodType<Bot>, 'bot')
export const parseCoach = (raw: unknown): ParseResult<Coach> =>
  parseVersioned(raw, COACH_SCHEMA_VERSION, coachMigrations, coachSchema as ZodType<Coach>, 'coach')
export const parseMatch = (raw: unknown): ParseResult<MatchRecord> =>
  parseVersioned(raw, SAVE_SCHEMA_VERSION, matchMigrations, matchSchema as ZodType<MatchRecord>, 'match')

/** The bot and coach inside have their own format versions, so they are upgraded first. */
export function parseUnfinished(raw: unknown): ParseResult<Unfinished> {
  if (typeof raw === 'object' && raw !== null && 'bot' in raw) {
    const doc = raw as Doc
    const bot = parseBot(doc.bot)
    if (!bot.ok) return bot
    const coach = doc.coach ? parseCoach(doc.coach) : null
    if (coach && !coach.ok) return coach
    raw = { ...doc, id: 'unfinished', bot: bot.value, coach: coach?.value ?? null }
  }
  return parseVersioned(raw, SAVE_SCHEMA_VERSION, unfinishedMigrations, unfinishedSchema as ZodType<Unfinished>, 'unfinished match')
}
