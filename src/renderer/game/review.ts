// Full-game analysis plus PGN import and export.
import { Chess } from 'chess.js'
import { analyseMoves, moveFacts, type MoveFacts, type PositionEval } from '@shared/analysis'
import type { EngineApi, EngineLine } from '@shared/engine-types'
import { SAVE_SCHEMA_VERSION, newId, type Eval, type MatchRecord, type MoveAnalysis } from '@shared/schema'
import { uciToMove } from '@shared/tactics'

/** FEN of every position, starting with the initial one. */
export function positionsOf(m: MatchRecord): string[] {
  const c = new Chess(m.startFen)
  return [c.fen(), ...m.moves.map((x) => { c.move(x.san); return c.fen() })]
}

/**
 * The review's search, fixed so the same game always gets the same grades: none of it
 * comes from the engine settings, which only affect play. The node cap only bounds
 * unusually complex positions.
 */
export const REVIEW_SEARCH = { depth: 16, nodes: 1_500_000, multipv: 2, threads: 1, hashMb: 64 } as const

/** Resolves to null when cancelled. Uses the analysis engine at full strength. */
export async function analyseGame(m: MatchRecord, engine: EngineApi, onProgress: (done: number, total: number) => void, cancelled: () => boolean): Promise<MoveAnalysis[] | null> {
  const fens = positionsOf(m)
  const out: PositionEval[] = []
  let fresh = true
  for (const fen of fens) {
    if (cancelled()) return null
    const c = new Chess(fen)
    const white = c.turn() === 'w'
    if (c.isCheckmate()) out.push({ eval: { mate: white ? -0.5 : 0.5 } })
    else if (c.isGameOver()) out.push({ eval: { cp: 0 } })
    else {
      // Two lines: the second choice shows whether the played move was the only good one.
      // Repeatable: one thread, limits in depth and nodes rather than time, and memory
      // cleared at the start, so the same game always gets the same grades.
      const r = await engine.search('analysis', { fen, ...REVIEW_SEARCH, newGame: fresh })
      fresh = false
      if (!r || cancelled()) return null
      const s = white ? 1 : -1
      const toEval = (l: EngineLine | undefined): Eval => (l?.mate !== undefined ? { mate: l.mate * s } : { cp: (l?.cp ?? 0) * s })
      const first = r.lines.find((l) => l.multipv === 1) ?? r.lines[0]
      const second = r.lines.find((l) => l.multipv === 2)
      out.push({
        eval: toEval(first), ...(second ? { second: toEval(second) } : {}),
        best: r.best ?? undefined, bestSan: r.best ? uciToMove(fen, r.best)?.san : undefined
      })
    }
    onProgress(out.length, fens.length)
  }
  return analyseMoves(out, m.moves.map((x) => x.uci), new Chess(m.startFen).turn(), factsOf(m))
}

/** Book, sacrifice and recapture facts for every move. */
export function factsOf(m: MatchRecord): MoveFacts[] {
  const c = new Chess(m.startFen)
  for (const x of m.moves) c.move(x.san)
  const played = c.history({ verbose: true })
  return played.map((mv, i) => moveFacts(mv, i + 1, played[i - 1]))
}

export function toPgn(m: MatchRecord): string {
  const c = new Chess(m.startFen)
  for (const x of m.moves) c.move(x.san)
  const set = (k: string, v: string) => c.setHeader(k, v.replace(/["\\]/g, "'"))
  set('Event', m.mode === 'battle' ? 'StockChess bot battle' : 'StockChess match'); set('Site', 'StockChess')
  set('Date', /^\d{4}-\d\d-\d\d/.test(m.date) ? m.date.slice(0, 10).replaceAll('-', '.') : '????.??.??'); set('Round', '-')
  set('White', m.white.name); set('Black', m.black.name); set('Result', m.result)
  if (m.white.startElo) set('WhiteElo', String(m.white.startElo))
  if (m.black.startElo) set('BlackElo', String(m.black.startElo))
  const [base, inc] = m.timeControl.split('+').map(Number)
  set('TimeControl', Number.isFinite(base) && Number.isFinite(inc) ? `${base * 60}+${inc}` : '-'); set('Termination', m.reason)
  return c.pgn({ maxWidth: 80 }) + '\n'
}

export function fromPgn(pgn: string, version: string): MatchRecord {
  const c = new Chess()
  // Only the first game of a multi-game file is used.
  // chess.js does not accept the escaped quotes that PGN allows in tags.
  const first = pgn.replace(/\r/g, '').trim().split(/\n\n(?=\[Event )/)[0].replace(/\\"/g, "'")
  try { c.loadPgn(first) } catch (e) { throw new Error(`This PGN could not be read: ${e instanceof Error ? e.message : e}`) }
  const moves = c.history({ verbose: true })
  if (!moves.length) throw new Error('This PGN contains no moves.')
  const h = c.getHeaders()
  const fen = h.SetUp === '1' && h.FEN ? h.FEN : undefined
  const player = (n: string | undefined, elo: string | undefined) => ({ name: (n && n !== '?' ? n : 'Unknown').slice(0, 80), avatar: 'builtin:knight', kind: 'human' as const, ...(Number(elo) ? { startElo: Number(elo) } : {}) })
  return {
    schemaVersion: SAVE_SCHEMA_VERSION, createdWith: version, id: newId('match'), date: new Date().toISOString(), mode: 'import',
    white: player(h.White ?? undefined, h.WhiteElo ?? undefined), black: player(h.Black ?? undefined, h.BlackElo ?? undefined),
    result: (['1-0', '0-1', '1/2-1/2'] as const).find((r) => r === h.Result) ?? '*', reason: (h.Termination && h.Termination !== '?' ? h.Termination : 'Imported game').slice(0, 80),
    timeControl: '-', ...(fen ? { startFen: fen } : {}), moves: moves.map((m) => ({ san: m.san, uci: m.lan })), activations: [], keep: false
  }
}
