// Classic bots, the opponent roster, favourites, and saves written by v0.1.0.
import { cpSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_BOTS } from '@shared/defaults'
import { parseBot } from '@shared/migrations'
import { OPENINGS } from '@shared/openings'
import { botCategory, categoryFor, difficultyOf, ratingKind, selectRoster, strengthChanges, toggleFavourite } from '@shared/roster'
import { BOT_SCHEMA_VERSION, SAVE_SCHEMA_VERSION, botSchema, ruleSchema, type Bot } from '@shared/schema'
import { failedCheck, isPrerelease, updatePlan } from '@shared/updates'
import { Storage } from '../../src/main/storage'
import { Match, unfinishedConfig } from '../../src/renderer/game/match'
import { FakeEngine, makeBot, matchConfig, playLine, until } from '../helpers'

const builtin = (id: string) => DEFAULT_BOTS.some((b) => b.id === id)
const CLASSIC = DEFAULT_BOTS.filter((b) => botCategory(b, builtin) === 'classic')
const rage = ruleSchema.parse({ id: 'rage', trigger: { type: 'playerChecks' }, actions: [{ type: 'increaseElo', value: 500 }] })

describe('default classic bots', () => {
  it('are the eight requested opponents at their ratings', () => {
    expect(CLASSIC.map((b) => [b.name, b.unrestricted ? 'unrestricted' : b.startingElo])).toEqual([
      ['Rookie', 400], ['Scout', 800], ['Ace', 1200], ['Knight', 1600], ['Bishop', 2000], ['Master', 2400], ['Grandmaster', 2800], ['Stockfish Unleashed', 'unrestricted']
    ])
  })
  it('have no abilities and no deliberate mistakes, so the label is the whole story', () => {
    for (const b of CLASSIC) {
      expect(b, b.name).toMatchObject({ classic: true, abilities: [], blunderProbability: 0, mistakeProbability: 0, inaccuracyProbability: 0 })
      expect(strengthChanges(b)).toBe(false)
    }
  })
  it('label simulated ratings as simulated', () => {
    expect(CLASSIC.map(ratingKind)).toEqual(['simulated', 'simulated', 'simulated', 'stockfish', 'stockfish', 'stockfish', 'stockfish', 'unrestricted'])
  })
  it('each have their own avatar, personality, dialogue and openings', () => {
    expect(new Set(CLASSIC.map((b) => b.avatar)).size).toBe(CLASSIC.length)
    for (const b of CLASSIC) {
      expect(b.description.length, b.name).toBeGreaterThan(30)
      expect(b.dialogue.greeting?.length, b.name).toBeGreaterThan(0)
      expect(Object.keys(b.dialogue).length, b.name).toBeGreaterThanOrEqual(5)
      for (const o of b.openings) expect(OPENINGS.some((x) => x.id === o), `${b.name}: ${o}`).toBe(true)
    }
  })
  it('the ability bots are still there, unchanged in kind', () => {
    expect(DEFAULT_BOTS.filter((b) => botCategory(b, builtin) === 'ability').map((b) => b.id)).toEqual(['evil-rozman', 'berserker', 'coward', 'sleeping-dragon', 'mirror'])
  })
})

describe('classic bots never change strength', () => {
  let match: Match | null = null
  afterEach(() => { match?.dispose(); match = null })

  it('cannot be saved with abilities', () => {
    expect(botSchema.safeParse({ ...makeBot({ classic: true }), abilities: [rage] }).success).toBe(false)
    expect(parseBot({ ...makeBot({ classic: true }), abilities: [rage] }).ok).toBe(false)
  })

  it('ignore abilities even if one is forced in, through checks, captures and undo', async () => {
    const e = new FakeEngine()
    // Bypasses the schema on purpose: the match must still refuse to change its strength.
    const sneaky = { ...makeBot({ classic: true, startingElo: 1600 }), abilities: [rage] } as Bot
    match = new Match(matchConfig({ black: { kind: 'bot', bot: sneaky } }), e, { rng: () => 0.5 })
    match.start()
    const elos: (number | undefined)[] = []
    const watch = () => elos.push(match!.getView().effective.b?.elo)
    match.playerMove('e2', 'e4'); await until(() => e.pending.length === 1)
    expect(e.pending[0].req.limitElo).toBe(1600); e.answer('f7f6'); await until(() => match!.getView().moves.length === 2); watch()
    match.playerMove('d1', 'h5'); await until(() => e.pending.length === 1) // check
    expect(e.pending[0].req.limitElo).toBe(1600); e.answer('g7g6'); await until(() => match!.getView().moves.length === 4); watch()
    match.playerMove('h5', 'g6'); await until(() => e.pending.length === 1) // capture
    expect(e.pending[0].req.limitElo).toBe(1600); watch()
    match.undo(); watch()
    expect(elos).toEqual([1600, 1600, 1600, 1600])
    expect(match.getView().activations).toEqual([])
  })

  it('keep their rating after an autosave and resume', async () => {
    const e = new FakeEngine()
    const b = makeBot({ classic: true, startingElo: 800, id: 'classic-x' })
    match = new Match(matchConfig({ black: { kind: 'bot', bot: b } }), e, { rng: () => 0.5 })
    match.start()
    await playLine(match, e, ['e2e4', 'e7e5', 'g1f3'])
    const saved = match.serialise(true)!
    match.dispose()
    const e2 = new FakeEngine()
    match = new Match(unfinishedConfig(saved, 1000), e2, { rng: () => 0.5, restore: saved })
    match.start()
    expect(match.getView().effective.b?.elo).toBe(800)
    expect(match.getView().moves).toHaveLength(3)
  })
})

describe('opponent roster', () => {
  const mine = makeBot({ id: 'mine', name: 'Polly', startingElo: 1900 })
  const all = [...DEFAULT_BOTS, mine]
  const ids = (category: Parameters<typeof selectRoster>[1]['category'], difficulty: Parameters<typeof selectRoster>[1]['difficulty'] = 'all', favs: string[] = []) =>
    selectRoster(all, { category, difficulty, query: '' }, builtin, favs).map((b) => b.id)

  it('sorts bots into classic, ability and custom', () => {
    expect(ids('classic')).toHaveLength(8)
    expect(ids('ability')).toHaveLength(5)
    expect(ids('custom')).toEqual(['mine'])
    // An edited built-in stays in its own category; a classic custom bot is still custom.
    expect(botCategory({ ...DEFAULT_BOTS[0], name: 'Edited' }, builtin)).toBe('classic')
    expect(botCategory(makeBot({ id: 'mine2', classic: true }), builtin)).toBe('custom')
  })
  it('filters by difficulty', () => {
    expect(ids('classic', 'beginner')).toEqual(['classic-rookie', 'classic-scout'])
    expect(ids('classic', 'intermediate')).toEqual(['classic-ace', 'classic-knight'])
    expect(ids('classic', 'advanced')).toEqual(['classic-bishop'])
    expect(ids('classic', 'master')).toEqual(['classic-master', 'classic-grandmaster', 'stockfish-unleashed'])
    expect(ids('custom', 'advanced')).toEqual(['mine'])
    expect(difficultyOf(makeBot({ startingElo: 999 }))).toBe('beginner')
    expect(difficultyOf(makeBot({ startingElo: 1000 }))).toBe('intermediate')
  })
  it('keeps favourites across categories and ignores deleted bots', () => {
    let favs = toggleFavourite([], 'mirror'); favs = toggleFavourite(favs, 'classic-ace'); favs = toggleFavourite(favs, 'deleted-bot')
    expect(ids('favourites', 'all', favs)).toEqual(['classic-ace', 'mirror'])
    favs = toggleFavourite(favs, 'mirror')
    expect(ids('favourites', 'all', favs)).toEqual(['classic-ace'])
  })
  it('opens on the tab that holds the chosen bot', () => {
    expect(categoryFor(DEFAULT_BOTS.find((b) => b.id === 'evil-rozman'), builtin)).toBe('ability')
    expect(categoryFor(mine, builtin)).toBe('custom')
    expect(categoryFor(undefined, builtin)).toBe('classic')
  })
  it('shows strength changes only when abilities are switched on', () => {
    expect(strengthChanges(makeBot({ abilities: [rage] }))).toBe(true)
    expect(strengthChanges(makeBot({ abilities: [{ ...rage, enabled: false }] }))).toBe(false)
  })
})

describe('update channels', () => {
  it('alpha players on Stable fall back to prereleases; Beta always includes them', () => {
    expect(isPrerelease('0.2.0')).toBe(true); expect(isPrerelease('1.0.0')).toBe(false); expect(isPrerelease('1.1.0-beta.1')).toBe(true)
    expect(updatePlan('0.2.0', 'stable')).toEqual({ allowPrerelease: false, fallBackToPrerelease: true })
    expect(updatePlan('1.0.0', 'stable')).toEqual({ allowPrerelease: false, fallBackToPrerelease: false })
    expect(updatePlan('1.0.0', 'beta')).toEqual({ allowPrerelease: true, fallBackToPrerelease: false })
  })
  it('a missing release is explained, not reported as a failure', () => {
    const err = (code: string, message = 'x') => Object.assign(new Error(message), { code })
    expect(failedCheck(err('ERR_UPDATER_LATEST_VERSION_NOT_FOUND'), 'stable')).toMatchObject({ status: 'unavailable', reason: expect.stringMatching(/no stable release/) })
    expect(failedCheck(err('ERR_UPDATER_NO_PUBLISHED_VERSIONS'), 'beta')).toMatchObject({ status: 'unavailable' })
    expect(failedCheck(err('', 'getaddrinfo ENOTFOUND github.com'), 'stable')).toEqual({ status: 'offline' })
    expect(failedCheck(err('', 'boom'), 'stable')).toMatchObject({ status: 'error' })
  })
})

// tests/fixtures/saves-v2 was written by the real v0.1.0 game, not by hand.
describe('version 2 saves from v0.1.0', () => {
  const fixture = path.resolve(__dirname, '../fixtures/saves-v2')
  const copy = () => { const dir = mkdtempSync(path.join(tmpdir(), 'stockchess-v2-')); cpSync(fixture, dir, { recursive: true }); return { dir, s: new Storage(dir) } }
  const read = (...p: string[]) => JSON.parse(readFileSync(path.join(...p), 'utf8')) as Record<string, unknown>

  it('upgrade every bot, keep every value, and back up each original', () => {
    const { dir, s } = copy()
    const bots = s.list('bots')
    expect(s.warnings).toEqual([])
    expect(bots.map((b) => b.id).sort()).toEqual(['bot_v010custom', 'bot_v010plain', 'stockfish-unleashed'])
    for (const b of bots) {
      const old = read(fixture, 'bots', `${b.id}.json`)
      expect(old.schemaVersion).toBe(2)
      expect(b).toMatchObject({ ...old, schemaVersion: BOT_SCHEMA_VERSION })
    }
    expect(readdirSync(path.join(dir, 'backups'))).toHaveLength(3)
    s.list('bots'); expect(readdirSync(path.join(dir, 'backups'))).toHaveLength(3)
  })
  it('player bots stay as they were; the edited Stockfish Unleashed becomes classic', () => {
    const bots = copy().s.list('bots')
    const by = (id: string) => bots.find((b) => b.id === id)!
    expect(by('bot_v010custom')).toMatchObject({ classic: false, abilities: [{ id: 'rage' }] })
    expect(by('bot_v010plain')).toMatchObject({ classic: false, abilities: [] })
    expect(by('stockfish-unleashed')).toMatchObject({ classic: true, thinkTimeMs: 1500, description: 'Edited in 0.1.0' })
  })
  it('settings carry over with no favourites yet', () => {
    expect(copy().s.settings()).toMatchObject({ playerName: 'Robin', musicVolume: 12, favouriteBots: [] })
  })
  it('the unfinished match resumes with its abilities intact', async () => {
    const u = copy().s.unfinished()!
    expect(u.schemaVersion).toBe(SAVE_SCHEMA_VERSION)
    expect(u.bot).toMatchObject({ name: 'Grumpy Gary', schemaVersion: BOT_SCHEMA_VERSION, classic: false, abilities: [{ id: 'rage' }] })
    expect(u.moves).toHaveLength(4)
    const m = new Match(unfinishedConfig(u, 1000), new FakeEngine(), { rng: () => 0.5, restore: u })
    m.start()
    expect(new Chess(m.getView().fen).moveNumber()).toBe(3)
    m.dispose()
  })
})
