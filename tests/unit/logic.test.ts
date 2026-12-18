import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Chess, type Move } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { analyseMoves, classify, moveAccuracy, summarise, winPercent } from '@shared/analysis'
import { coachBeforeMove, coachOnMove } from '@shared/coach'
import { DEFAULT_BOTS, DEFAULT_COACHES } from '@shared/defaults'
import { parseBot, parseCoach } from '@shared/migrations'
import { OPENINGS, bookMove, nameOpening } from '@shared/openings'
import { effective, initialAbilityState } from '@shared/rules'
import { BOT_SCHEMA_VERSION, botSchema } from '@shared/schema'
import { allocateTime, chooseMove, pickError, pickSimulated, toCandidates } from '@shared/strength'
import { hangingPieces, mateThreat, PIECE_VALUE, sacrificeValue } from '@shared/tactics'
import type { EngineApi, EngineLine, SearchRequest } from '@shared/engine-types'
import { Storage } from '../../src/main/storage'
import { parseInfo } from '../../src/main/uci-engine'

const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const line = (uci: string, cp: number, i: number): EngineLine => ({ multipv: i, depth: 10, cp, pv: [uci] })

describe('analysis maths', () => {
  it('win percentage is symmetric and monotonic', () => {
    expect(winPercent({ cp: 0 })).toBe(50)
    expect(winPercent({ cp: 100 }) + winPercent({ cp: -100 })).toBeCloseTo(100)
    expect(winPercent({ mate: 3 })).toBe(100)
    expect(winPercent({ mate: -3 })).toBe(0)
  })
  it('classifies by expected-score loss', () => {
    expect([classify(50, true), classify(1, false), classify(4, false), classify(7, false), classify(12, false), classify(20, false)])
      .toEqual(['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'])
    expect(moveAccuracy(0)).toBeCloseTo(100, 0)
  })
  it('attributes blunders and missed chances to the right side', () => {
    const a = analyseMoves(
      [{ eval: { cp: 0 }, best: 'e2e4' }, { eval: { cp: 20 }, best: 'e7e5' }, { eval: { cp: 600 }, best: 'd1h5' }, { eval: { cp: 0 } }],
      ['e2e4', 'f7f6', 'a2a3']
    )
    // White gives back the gift but is no worse than before Black's blunder: a miss.
    expect(a.map((m) => m.cls)).toEqual(['best', 'blunder', 'miss'])
    expect(a[2].missed).toBe(true)
    expect(summarise(a, 'b').counts.blunder).toBe(1)
    expect(summarise(a, 'w').counts.miss).toBe(1)
    expect(summarise(a, 'w').missed).toBe(1)
  })
})

describe('tactics', () => {
  it('finds hanging pieces and ignores defended trades', () => {
    expect(hangingPieces('4k3/8/8/3q4/8/8/8/R3K2Q w - - 0 1').map((h) => h.square)).toContain('h1')
    expect(hangingPieces(new Chess().fen())).toEqual([])
  })
  it('detects a mate threat', () => {
    expect(mateThreat('r1bqk1nr/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 1')?.san).toBe('Qxf7#')
    expect(mateThreat(new Chess().fen())).toBeNull()
  })
  it('recognises sacrifices', () => {
    const c = new Chess('rnbqkb1r/pppp1ppp/5n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1')
    const sac = c.moves({ verbose: true }).find((m) => m.san.startsWith('Qg5'))
    expect(sac && sacrificeValue(sac)).toBe(0)
    const bxf7 = new Chess('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1').moves({ verbose: true }).find((m) => m.san === 'Bxf7+')!
    expect(sacrificeValue(bxf7)).toBeGreaterThan(0)
  })
})

describe('sacrifice value', () => {
  it('gives the same answer as listing every reply, for all moves of random games', () => {
    const slow = (m: Move): number => {
      const after = new Chess(m.after)
      const replies = after.moves({ verbose: true }).filter((r) => r.to === m.to)
      const invested = PIECE_VALUE[m.piece] - (m.captured ? PIECE_VALUE[m.captured] : 0)
      if (!replies.length || m.piece === 'k' || invested <= 0) return 0
      const cheapest = Math.min(...replies.map((r) => PIECE_VALUE[r.piece]))
      return after.isAttacked(m.to, m.color) ? Math.max(0, invested - cheapest) : invested
    }
    const r = seeded(5)
    for (let g = 0; g < 6; g++) {
      const c = new Chess()
      while (!c.isGameOver() && c.history().length < 80) {
        const moves = c.moves({ verbose: true })
        const m = moves[Math.floor(r() * moves.length)]
        for (const x of [m, moves[0], moves[moves.length - 1]]) if (sacrificeValue(x) !== slow(x)) throw new Error(`${c.fen()} ${x.san}`)
        c.move(m)
      }
    }
  })
})

describe('openings', () => {
  it('every book line is legal', () => {
    for (const o of OPENINGS) { const c = new Chess(); for (const m of o.moves) expect(() => c.move(m), `${o.id} ${m}`).not.toThrow() }
  })
  it('follows preferences only while the game matches', () => {
    expect(bookMove(['italian'], ['e4', 'e5'], 'w', () => 0)).toBe('Nf3')
    expect(bookMove(['italian'], ['e4', 'c5'], 'w', () => 0)).toBeNull()
    expect(bookMove(['italian'], ['e4'], 'b', () => 0)).toBeNull()
    expect(nameOpening(['e4', 'c5', 'Nf3', 'd6', 'd4'])).toMatch(/Sicilian/)
  })
})

describe('move selection', () => {
  const cands = toCandidates([line('a', 50, 1), line('b', -20, 2), line('c', -120, 3), line('d', -500, 4)])
  it('deliberate errors use real losses and respect the severity limit', () => {
    expect(pickError(cands, 'blunder', 2000, () => 0)).toMatchObject({ kind: 'blunder', cand: { uci: 'd', loss: 550 } })
    expect(pickError(cands, 'blunder', 300, () => 0)).toMatchObject({ kind: 'mistake', cand: { uci: 'c' } })
    expect(pickError([cands[0]], 'blunder', 2000, () => 0)).toBeNull()
  })
  it('simulated Elo loses less on average as the rating rises', () => {
    const avg = (elo: number) => { const r = seeded(7); let s = 0; for (let i = 0; i < 4000; i++) s += pickSimulated(cands, elo, 2000, r).loss; return s / 4000 }
    const v = [100, 400, 700, 1000, 1300].map(avg)
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1])
  })

  const run = async (over: Record<string, unknown>) => {
    const reqs: SearchRequest[] = []
    const engine: EngineApi = { stop: () => {}, search: async (_r, q) => { reqs.push(q); return { best: 'e2e4', depth: 10, lines: [line('e2e4', 40, 1), line('g1h3', -80, 2), line('g2g4', -300, 3)] } } }
    const bot = botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, id: 't', name: 'T', startingElo: 1500, sacrifice: 0, ...over })
    const chess = new Chess()
    const move = await chooseMove({ engine, role: 'white', bot, eff: effective(bot, initialAbilityState()), startFen: chess.fen(), moves: [], history: [], chess, movetime: 100, rng: seeded(3) })
    return { reqs, move }
  }
  it('routes each mode to different engine commands', async () => {
    expect((await run({ startingElo: 1800 })).reqs).toMatchObject([{ limitElo: 1800 }])
    const sim = await run({ startingElo: 500 })
    expect(sim.reqs[0].limitElo).toBeUndefined()
    expect(sim.reqs[0].multipv).toBe(256)
    const full = await run({ unrestricted: true, blunderProbability: 100 })
    expect(full.reqs).toHaveLength(1)
    expect(full.reqs[0].limitElo).toBeUndefined()
    expect(full.move?.source).toBe('unrestricted')
  })
  it('blunders happen when asked for, and never when disabled', async () => {
    expect((await run({ blunderProbability: 100 })).move).toMatchObject({ uci: 'g2g4', source: 'blunder' })
    const off = await run({ blunderProbability: 100, blundersEnabled: false })
    expect(off.move?.source).toBe('native')
    for (let i = 0; i < 30; i++) expect((await run({ startingElo: 100, blundersEnabled: false })).move?.uci).not.toBe('g2g4')
  })
  it('never spends more than half the remaining clock', () => {
    expect(allocateTime(5000, 60_000, 1000, 0)).toBe(40)
    expect(allocateTime(5000, 3000, null, 0)).toBe(3000)
  })
})

describe('coach', () => {
  const coach = DEFAULT_COACHES.find((c) => c.id === 'coach-iron')!
  it('explains a mistake using the engine lines', () => {
    const c = new Chess()
    c.move('e4'); c.move('e5')
    const fenBefore = c.fen()
    const move = c.move('Qh5'); c.move('Nc6'); c.undo()
    const msg = coachOnMove(coach, { fenBefore, move, cls: 'mistake', loss: 12, bestPv: ['g1f3'], replyPv: ['b8c6'], mateAgainst: false }, () => 0.5)!
    expect(msg.text).toContain('12%'); expect(msg.text).toContain('Nf3'); expect(msg.text).toContain('Nc6')
  })
  it('warns about a real mate threat', () => {
    const msg = coachBeforeMove(coach, 'r1bqk1nr/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 1', [], () => 0.5)
    expect(msg?.text).toContain('Qxf7#')
  })
})

describe('imports and migrations', () => {
  it('accepts every default bot and coach', () => {
    for (const b of DEFAULT_BOTS) expect(parseBot(JSON.parse(JSON.stringify(b))).ok, b.name).toBe(true)
    for (const c of DEFAULT_COACHES) expect(parseCoach(JSON.parse(JSON.stringify(c))).ok).toBe(true)
  })
  it('accepts the documented minimal example and legacy files', () => {
    expect(parseBot({ schemaVersion: 1, createdWith: '0.1.0', name: 'Evil Rozman', startingElo: 1600, abilities: [] }).ok).toBe(true)
    expect(parseBot({ name: 'Old', elo: 900 })).toMatchObject({ ok: true, migratedFrom: 0, value: { startingElo: 900 } })
  })
  it('rejects future versions, bad values and active content', () => {
    expect(parseBot({ schemaVersion: 99, name: 'X', startingElo: 1000 })).toMatchObject({ ok: false, reason: 'future' })
    expect(parseBot({ schemaVersion: 1, name: 'X', startingElo: 9000 }).ok).toBe(false)
    expect(parseBot({ schemaVersion: 1, name: 'X', startingElo: 1000, avatar: 'data:image/svg+xml;base64,PHN2Zz4=' }).ok).toBe(false)
    expect(parseBot({ schemaVersion: 1, name: 'X', startingElo: 1000, avatar: 'https://example.com/a.png' }).ok).toBe(false)
    expect(parseBot({ schemaVersion: 1, name: 'X', startingElo: 1000, id: '../../evil' }).ok).toBe(false)
    const r = parseBot({ schemaVersion: 1, name: 'X', startingElo: 1000, onload: 'alert(1)' })
    expect(r.ok && 'onload' in r.value).toBe(false)
  })
})

describe('storage', () => {
  const fresh = () => { const dir = mkdtempSync(path.join(tmpdir(), 'stockchess-test-')); return { dir, s: new Storage(dir) } }
  it('round-trips, and deletion goes to trash', () => {
    const { dir, s } = fresh()
    s.save('bots', DEFAULT_BOTS[0])
    const { updatedAt, ...saved } = s.list('bots')[0]
    expect(Date.parse(updatedAt)).toBeGreaterThan(Date.now() - 60_000)
    expect(saved).toEqual({ ...DEFAULT_BOTS[0], updatedAt: undefined })
    s.remove('bots', DEFAULT_BOTS[0].id)
    expect(s.list('bots')).toEqual([])
    expect(readdirSync(path.join(dir, 'trash'))).toHaveLength(1)
    expect(() => s.remove('bots', '../settings')).toThrow()
  })
  it('quarantines corruption, backs up migrations, leaves future files alone', () => {
    const { dir, s } = fresh()
    writeFileSync(path.join(dir, 'bots', 'bad.json'), '{ nope')
    writeFileSync(path.join(dir, 'bots', 'old.json'), JSON.stringify({ id: 'old', name: 'Old', elo: 900 }))
    writeFileSync(path.join(dir, 'bots', 'new.json'), JSON.stringify({ schemaVersion: 99, id: 'new' }))
    expect(s.list('bots').map((b) => b.id)).toEqual(['old'])
    expect(readdirSync(path.join(dir, 'quarantine'))).toHaveLength(1)
    expect(readdirSync(path.join(dir, 'backups'))).toHaveLength(1)
    expect(JSON.parse(readFileSync(path.join(dir, 'bots', 'new.json'), 'utf8')).schemaVersion).toBe(99)
    expect(() => s.save('bots', { ...DEFAULT_BOTS[0], id: 'new' })).toThrow(/format version 99/)
  })
  it('recovers settings field by field', () => {
    const { dir, s } = fresh()
    writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ schemaVersion: 1, settings: { masterVolume: 12, fpsLimit: 'lots' } }))
    expect(s.settings()).toMatchObject({ masterVolume: 12, fpsLimit: 60 })
  })
})

describe('UCI parsing', () => {
  it('reads scores and ignores bounds', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -34 nodes 1 pv e2e4 e7e5')).toEqual({ multipv: 2, depth: 12, cp: -34, pv: ['e2e4', 'e7e5'] })
    expect(parseInfo('info depth 5 score mate -2 pv a1a2')).toMatchObject({ mate: -2 })
    expect(parseInfo('info depth 5 score cp 10 lowerbound pv a1a2')).toBeNull()
    expect(parseInfo('info string hello')).toBeNull()
  })
})
