// Pairings and standings for bot battles. Pure functions.
import type { Bot, BotStats, Leaderboard } from '@shared/schema'
import type { MatchResult } from './match'

export interface Pairing { white: string; black: string }
export interface Standing { id: string; wins: number; draws: number; losses: number; points: number }

/** Circle method. Every pair meets once per cycle; colours swap in the next cycle. */
export function roundRobin(ids: string[], cycles: number): Pairing[] {
  const slots: (string | null)[] = ids.length % 2 ? [...ids, null] : [...ids]
  const n = slots.length
  const out: Pairing[] = []
  for (let c = 0; c < cycles; c++) {
    const ring = [...slots]
    for (let round = 0; round < n - 1; round++) {
      for (let i = 0; i < n / 2; i++) {
        const a = ring[i]; const b = ring[n - 1 - i]
        if (a === null || b === null) continue
        // Alternate within a cycle so nobody is stuck with one colour.
        const swap = (round + i + c) % 2 === 1
        out.push(swap ? { white: b, black: a } : { white: a, black: b })
      }
      ring.splice(1, 0, ring.pop()!)
    }
  }
  return out
}

export function standings(ids: string[], results: (Pairing & { winner: MatchResult['winner'] })[]): Standing[] {
  const table = new Map(ids.map((id) => [id, { id, wins: 0, draws: 0, losses: 0, points: 0 }]))
  for (const r of results) {
    const w = table.get(r.white)!; const b = table.get(r.black)!
    if (r.winner === null) { w.draws++; b.draws++; w.points += 0.5; b.points += 0.5 }
    else { const [x, y] = r.winner === 'w' ? [w, b] : [b, w]; x.wins++; x.points++; y.losses++ }
  }
  return [...table.values()].sort((a, b) => b.points - a.points || b.wins - a.wins)
}

const entry = (b: Bot, old?: BotStats): BotStats => ({ wins: 0, losses: 0, draws: 0, activations: 0, tournamentsWon: 0, ...old, name: b.name, avatar: b.avatar })

export function recordResult(board: Leaderboard, white: Bot, black: Bot, winner: MatchResult['winner'], activations: { w: number; b: number }): Leaderboard {
  const w = entry(white, board[white.id]); const b = entry(black, board[black.id])
  w.activations += activations.w; b.activations += activations.b
  if (winner === null) { w.draws++; b.draws++ } else if (winner === 'w') { w.wins++; b.losses++ } else { b.wins++; w.losses++ }
  return { ...board, [white.id]: w, [black.id]: b }
}

export const recordChampion = (board: Leaderboard, bot: Bot): Leaderboard => {
  const e = entry(bot, board[bot.id])
  return { ...board, [bot.id]: { ...e, tournamentsWon: e.tournamentsWon + 1 } }
}
