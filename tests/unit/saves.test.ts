// Save compatibility. tests/fixtures/saves-v1 was written by the first 0.1.0 build, not by hand.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BOTS } from '@shared/defaults'
import { expiredMatches, matchesText, selectBots, selectCoaches } from '@shared/library'
import { BOT_SCHEMA_VERSION, COACH_SCHEMA_VERSION, SAVE_SCHEMA_VERSION, type MatchRecord } from '@shared/schema'
import { Storage } from '../../src/main/storage'
import { positionsOf, toPgn } from '../../src/renderer/game/review'
import { makeBot } from '../helpers'

const fixture = path.resolve(__dirname, '../fixtures/saves-v1')
const read = (...p: string[]) => JSON.parse(readFileSync(path.join(...p), 'utf8')) as Record<string, unknown>
const copy = () => { const dir = mkdtempSync(path.join(tmpdir(), 'stockchess-saves-')); cpSync(fixture, dir, { recursive: true }); return { dir, s: new Storage(dir) } }

describe('version 1 saves', () => {
  it('load completely, keep every value, and leave a backup of each original', () => {
    const { dir, s } = copy()
    const bots = s.list('bots'); const coaches = s.list('coaches'); const matches = s.list('matches')
    expect([bots.length, coaches.length, matches.length]).toEqual([1, 1, 2])
    expect(s.warnings).toEqual([])
    for (const [kind, items] of [['bots', bots], ['coaches', coaches], ['matches', matches]] as const) for (const item of items) {
      const old = read(fixture, kind, `${item.id}.json`)
      expect(old.schemaVersion).toBe(1)
      expect(item).toMatchObject({ ...old, schemaVersion: kind === 'bots' ? BOT_SCHEMA_VERSION : kind === 'coaches' ? COACH_SCHEMA_VERSION : SAVE_SCHEMA_VERSION })
    }
    expect(bots[0]).toMatchObject({ voice: { enabled: true, pitch: 1 }, abilities: [{ sound: 'auto', effect: 'auto', colour: '' }] })
    expect(readdirSync(path.join(dir, 'backups'))).toHaveLength(4)
    expect(read(dir, 'bots', `${bots[0].id}.json`).schemaVersion).toBe(BOT_SCHEMA_VERSION)
    // Loading again is a no-op.
    s.list('bots'); expect(readdirSync(path.join(dir, 'backups'))).toHaveLength(4)
  })
  it('old matches can still be replayed and exported', () => {
    for (const m of copy().s.list('matches')) { expect(positionsOf(m)).toHaveLength(m.moves.length + 1); expect(toPgn(m)).toContain('[White ') }
  })
  it('settings carry over, with defaults for what is new', () => {
    const { s } = copy()
    expect(s.settings()).toMatchObject({ musicVolume: 10, boardTheme: 'emerald', playerName: 'You', tutorialDone: false, customBoard: { light: '#dfe9df' } })
    // The bot battle limit went with bot battles in 0.4.0.
    expect(s.settings()).not.toHaveProperty('keepBattles')
  })
  it('the leaderboard from bot battles is left exactly as it was', () => {
    const { dir, s } = copy()
    const before = readFileSync(path.join(dir, 'leaderboard.json'), 'utf8')
    s.list('bots'); s.list('coaches'); s.list('matches'); s.settings(); s.unfinished()
    s.saveSettings(s.settings())
    expect(readFileSync(path.join(dir, 'leaderboard.json'), 'utf8')).toBe(before)
    expect(readdirSync(path.join(dir, 'quarantine'))).toEqual([])
  })
  it('one bad nested setting does not reset the others', () => {
    const { dir, s } = copy()
    writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ schemaVersion: 2, settings: { musicVolume: 3, customBoard: { light: 'red' }, playerName: '   ', customPieces: { images: { wk: 'javascript:alert(1)' } } } }))
    expect(s.settings()).toMatchObject({ musicVolume: 3, customBoard: { light: '#dfe9df' }, playerName: 'You', customPieces: { images: {} } })
  })
  it('a half-written temporary file from a crash is ignored', () => {
    const { dir, s } = copy()
    writeFileSync(path.join(dir, 'bots', 'x.json.123.tmp'), '{"sch')
    expect(s.list('bots')).toHaveLength(1)
    expect(readdirSync(path.join(dir, 'quarantine'))).toEqual([])
  })
})

describe('unfinished match file', () => {
  it('is quarantined when damaged and untouched when newer', () => {
    const { dir, s } = copy()
    const file = path.join(dir, 'unfinished.json')
    expect(s.unfinished()).toBeNull()
    writeFileSync(file, '{ nope'); expect(s.unfinished()).toBeNull(); expect(existsSync(file)).toBe(false)
    writeFileSync(file, JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION + 1, bot: DEFAULT_BOTS[0], coach: null }))
    expect(s.unfinished()).toBeNull(); expect(existsSync(file)).toBe(true)
    expect(() => s.saveUnfinished({ hello: 1 })).toThrow()
    s.clearUnfinished(); expect(existsSync(file)).toBe(false)
  })
})

const rec = (id: string, mode: MatchRecord['mode'], day: number, keep = false, result: MatchRecord['result'] = '1-0'): MatchRecord =>
  ({ ...copyMatch, id, mode, keep, result, date: `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z` })
const copyMatch = copy().s.list('matches')[0]

describe('history limits', () => {
  it('remove only the oldest finished games, never kept, imported or unfinished matches or old bot battles', () => {
    const all = [rec('a', 'play', 1), rec('b', 'play', 2), rec('c', 'play', 3, true), rec('d', 'play', 4), rec('e', 'battle', 1), rec('f', 'battle', 2), rec('g', 'import', 1), rec('h', 'play', 0, false, '*')]
    expect(expiredMatches(all, { keepMatches: 1 })).toEqual(['b', 'a'])
    expect(expiredMatches(all, { keepMatches: 0 })).toEqual([])
    const { dir, s } = copy()
    all.forEach((m) => s.save('matches', m))
    // The main process checks again, whatever it is asked to remove.
    s.pruneMatches(['a', 'c', 'e', 'g', 'h', 'missing'])
    expect(readdirSync(path.join(dir, 'matches'))).toHaveLength(2 + 7)
    expect(readdirSync(path.join(dir, 'trash'))).toEqual([])
    expect(() => s.pruneMatches(['../settings'])).toThrow()
  })
  it('old deleted matches leave the trash, bots and coaches never do', () => {
    const { dir, s } = copy()
    s.save('bots', makeBot({ id: 'gone' })); s.save('matches', rec('m', 'play', 1))
    s.remove('bots', 'gone'); s.remove('matches', 'm')
    s.cleanTrash(); expect(readdirSync(path.join(dir, 'trash'))).toHaveLength(2)
    s.cleanTrash(Date.now() + 31 * 86_400_000)
    expect(readdirSync(path.join(dir, 'trash')).map((f) => /-bots-gone\.json$/.test(f))).toEqual([true])
  })
})

describe('library search', () => {
  const builtin = (id: string) => DEFAULT_BOTS.some((b) => b.id === id)
  const bots = [...DEFAULT_BOTS, makeBot({ id: 'mine', name: 'Zoë', updatedAt: '2026-01-01' })]
  const ids = (o: Partial<Parameters<typeof selectBots>[1]>) => selectBots(bots, { query: '', filter: 'all', sort: 'default', ...o }, builtin).map((b) => b.id)
  it('searches, filters and sorts bots', () => {
    expect(matchesText('ZOE', 'Zoë')).toBe(true)
    expect(ids({ query: 'zoe' })).toEqual(['mine'])
    expect(ids({ query: 'reflection' })).toEqual(['mirror']) // by ability name
    expect(ids({ filter: 'mine' })).toEqual(['mine'])
    expect(ids({ filter: 'unrestricted' })).toEqual(['stockfish-unleashed'])
    expect(ids({ filter: 'abilities' })).not.toContain('stockfish-unleashed')
    expect(ids({ sort: 'strong' })[0]).toBe('stockfish-unleashed')
    expect(ids({ sort: 'weak' })[0]).toBe('classic-rookie')
    expect(ids({ filter: 'classic' })).toEqual(DEFAULT_BOTS.filter((b) => b.classic).map((b) => b.id))
    expect(ids({ sort: 'recent' })[0]).toBe('mine')
    expect(ids({})).toEqual(bots.map((b) => b.id))
  })
  it('sorts coaches by strictness', () => {
    const c = copy().s.list('coaches')[0]
    const list = [{ ...c, id: 'a', strictness: 10 }, { ...c, id: 'b', strictness: 90 }]
    expect(selectCoaches(list, { query: '', filter: 'all', sort: 'strict' }, () => false).map((x) => x.id)).toEqual(['b', 'a'])
  })
})
