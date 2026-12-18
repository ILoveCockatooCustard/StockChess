// Opponent categories, difficulty bands, rating labels and favourites for the opponent screen.
import { matchesText } from './library'
import { NATIVE_ELO_MIN, type Bot } from './schema'

/** Built-in classic bots, built-in ability bots, and everything the player made or imported. */
export type BotCategory = 'classic' | 'ability' | 'custom'
export const CATEGORIES: readonly (readonly [BotCategory | 'favourites', string])[] = [
  ['classic', 'Classic'], ['ability', 'Ability'], ['custom', 'Custom'], ['favourites', 'Favourites']
]

export const botCategory = (b: Bot, isBuiltin: (id: string) => boolean): BotCategory =>
  !isBuiltin(b.id) ? 'custom' : b.classic ? 'classic' : 'ability'

/** Bands by starting rating. Unrestricted bots are always Master. */
export const DIFFICULTIES = [
  ['beginner', 'Beginner', 0], ['intermediate', 'Intermediate', 1000], ['advanced', 'Advanced', 1800], ['master', 'Master', 2400]
] as const
export type Difficulty = (typeof DIFFICULTIES)[number][0]

export function difficultyOf(b: Bot): Difficulty {
  if (b.unrestricted) return 'master'
  return [...DIFFICULTIES].reverse().find(([, , from]) => b.startingElo >= from)![0]
}

/** How the rating is produced, so the label never claims more than it is. */
export type RatingKind = 'unrestricted' | 'stockfish' | 'simulated'
export const ratingKind = (b: Bot): RatingKind => (b.unrestricted ? 'unrestricted' : b.startingElo < NATIVE_ELO_MIN ? 'simulated' : 'stockfish')
export const RATING_NOTES: Record<RatingKind, string> = {
  unrestricted: 'Full Stockfish strength',
  stockfish: 'Rated by Stockfish’s own limiter',
  simulated: 'Simulated rating: below 1320 Elo'
}

/** Whether the strength can change during a match. Abilities only change it when they are switched on. */
export const strengthChanges = (b: Bot): boolean => !b.classic && b.abilities.some((a) => a.enabled)

export interface RosterView { category: BotCategory | 'favourites'; difficulty: Difficulty | 'all'; query: string }

export function selectRoster(bots: Bot[], v: RosterView, isBuiltin: (id: string) => boolean, favourites: readonly string[]): Bot[] {
  const fav = new Set(favourites)
  return bots.filter((b) =>
    (v.category === 'favourites' ? fav.has(b.id) : botCategory(b, isBuiltin) === v.category) &&
    (v.difficulty === 'all' || difficultyOf(b) === v.difficulty) &&
    matchesText(v.query, b.name, b.description, b.personality, ...b.abilities.map((a) => a.name)))
}

export const toggleFavourite = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

/** The category to open on: the one that holds the chosen bot. */
export const categoryFor = (b: Bot | undefined, isBuiltin: (id: string) => boolean): BotCategory => (b ? botCategory(b, isBuiltin) : 'classic')
