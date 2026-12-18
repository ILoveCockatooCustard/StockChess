// Coach commentary. Every factual statement comes from an engine evaluation or
// from legal-move analysis; personality only changes the wrapping.
import type { Move } from 'chess.js'
import type { Coach, MoveClass } from './schema'
import { hangingPieces, mateThreat, PIECE_NAME, pvToSan, uciToMove } from './tactics'

type Voice = { greeting: string[]; praise: string[]; criticism: string[]; warning: string[]; win: string[]; loss: string[]; quip: string[] }

const VOICES: Record<Coach['personality'], Voice> = {
  friendly: {
    greeting: ['Hello! I will keep an eye on things with you.'], praise: ['Nice one!', 'Well spotted!'], criticism: ['Not quite the best here.', 'Let us look at that one again.'],
    warning: ['Careful!', 'Heads up!'], win: ['Great game! You earned that.'], loss: ['Good effort. The review will show where it turned.'], quip: ['Even grandmasters need tea breaks.', 'Pieces like being useful. So do owls.']
  },
  strict: {
    greeting: ['Sit up. Concentrate.'], praise: ['Correct.', 'Acceptable.'], criticism: ['Wrong.', 'Sloppy.', 'Unacceptable.'],
    warning: ['Attention.', 'Look at the board.'], win: ['Good. Now review your errors.'], loss: ['Study this game.'], quip: ['That was not a joke. I do not joke.']
  },
  sarcastic: {
    greeting: ['Oh good, another masterpiece in the making.'], praise: ['Look at you, finding moves.', 'I am almost impressed.'], criticism: ['Bold. Bad, but bold.', 'Well, that is certainly a legal move.'],
    warning: ['Not to alarm you, but…', 'Small detail you may enjoy:'], win: ['You won. I will alert the press.'], loss: ['A moral victory, perhaps.'], quip: ['The pawns are filing a complaint.', 'I have seen better plans on a napkin.']
  },
  evil: {
    greeting: ['Come, apprentice. Let us ruin someone’s evening.'], praise: ['Yes… cruel and correct.', 'Deliciously wicked.'], criticism: ['Pathetic. Mercy does not suit you.', 'You disappoint the darkness.'],
    warning: ['They are plotting, apprentice.', 'I smell treachery.'], win: ['Their suffering is complete.'], loss: ['Remember this humiliation. Use it.'], quip: ['Pawns are merely snacks with ambition.', 'I keep a jar of captured bishops.']
  },
  encouraging: {
    greeting: ['You have got this!'], praise: ['Fantastic!', 'Yes! Exactly like that!'], criticism: ['Good try! Here is something even better.', 'Every mistake is a lesson!'],
    warning: ['Quick check before you move!', 'You can handle this!'], win: ['You were amazing!'], loss: ['So proud of how you fought!'], quip: ['High five! Well, high rook.', 'Knights believe in you.']
  },
  grandmaster: {
    greeting: ['Let us play good chess.'], praise: ['Precise.', 'The principled move.'], criticism: ['Imprecise.', 'This concedes the advantage.'],
    warning: ['Consider the opponent’s idea.', 'There is a concrete threat.'], win: ['A clean result.'], loss: ['Instructive. Analyse it.'], quip: ['Chess is ninety-nine percent tactics. The rest is coffee.']
  }
}

export type CoachTone = 'info' | 'praise' | 'criticism' | 'warning'
export interface CoachMessage { text: string; tone: CoachTone }

const choose = <T,>(a: T[], rng: () => number): T => a[Math.floor(rng() * a.length)]

function voice(coach: Coach, key: keyof Coach['dialogue'] & keyof Voice, rng: () => number): string {
  const custom = coach.dialogue[key]?.filter((l) => l.trim())
  return choose(custom?.length ? custom : VOICES[coach.personality][key], rng)
}
const quip = (coach: Coach, rng: () => number): string =>
  rng() * 250 < coach.humour ? ` ${choose(VOICES[coach.personality].quip, rng)}` : ''

export const coachGreeting = (c: Coach, rng: () => number = Math.random): CoachMessage => ({ text: voice(c, 'greeting', rng), tone: 'info' })
export const coachFarewell = (c: Coach, won: boolean | null, rng: () => number = Math.random): CoachMessage | null =>
  won === null ? { text: 'A draw. Review the game to find the turning points.', tone: 'info' } : { text: voice(c, won ? 'win' : 'loss', rng), tone: won ? 'praise' : 'info' }

export interface PlayedMove {
  fenBefore: string
  move: Move
  cls: MoveClass
  /** Expected-score loss in percentage points. */
  loss: number
  /** Engine's best line before the move. */
  bestPv: string[]
  /** Engine's reply line after the move. */
  replyPv: string[]
  mateAgainst: boolean
}

/** Feedback on a move the player just made. */
export function coachOnMove(coach: Coach, p: PlayedMove, rng: () => number = Math.random): CoachMessage | null {
  // Strict coaches react to smaller errors: 4 points at 100, 16 points at 0.
  const threshold = 16 - coach.strictness * 0.12
  if (p.loss < threshold) {
    const praiseworthy = p.cls === 'brilliant' || p.cls === 'great' || p.cls === 'best' || p.cls === 'excellent'
    if (!praiseworthy || rng() * 300 > coach.frequency * (1.3 - coach.strictness / 100)) return null
    const why = p.cls === 'best' ? `${p.move.san} is the engine’s first choice.` : `${p.move.san} keeps your position healthy.`
    return { text: `${voice(coach, 'praise', rng)} ${why}${quip(coach, rng)}`, tone: 'praise' }
  }
  const parts = [voice(coach, 'criticism', rng)]
  parts.push(`${p.move.san} costs about ${Math.round(p.loss)}% of your winning chances.`)
  if (coach.explainMistakes) {
    const reply = p.replyPv[0] ? uciToMove(p.move.after, p.replyPv[0]) : null
    if (p.mateAgainst && reply) parts.push(`It allows a forced checkmate, starting with ${reply.san}.`)
    else if (reply?.captured) parts.push(`It allows ${reply.san}, taking your ${PIECE_NAME[reply.captured]} on ${reply.to}.`)
    else if (reply) parts.push(`The strongest reply is ${reply.san}.`)
    if (p.bestPv[0] && p.bestPv[0] !== p.move.lan) {
      const line = pvToSan(p.fenBefore, p.bestPv, coach.difficulty === 'advanced' ? 5 : 1)
      const best = uciToMove(p.fenBefore, p.bestPv[0])
      if (line.length && coach.difficulty === 'advanced') parts.push(`Better was ${line.join(' ')}.`)
      else if (best && coach.difficulty === 'beginner') parts.push(`Moving the ${PIECE_NAME[best.piece]} to ${best.to} (${best.san}) was better.`)
      else if (best) parts.push(`${best.san} was better.`)
    }
  }
  return { text: parts.join(' ') + quip(coach, rng), tone: 'criticism' }
}

/** Advice before the player moves. `bestPv` may be empty when no evaluation is available. */
export function coachBeforeMove(coach: Coach, fen: string, bestPv: string[], rng: () => number = Math.random): CoachMessage | null {
  if (coach.warnMate) {
    const mate = mateThreat(fen)
    if (mate) {
      const detail = coach.difficulty === 'advanced' ? 'There is a mate threat against you.' : `Your opponent is threatening checkmate with ${mate.san}.`
      return { text: `${voice(coach, 'warning', rng)} ${detail}`, tone: 'warning' }
    }
  }
  if (coach.warnHanging) {
    const hanging = hangingPieces(fen).filter((h) => h.piece !== 'p' || coach.frequency >= 80)
    if (hanging.length && rng() * 100 < 40 + coach.frequency) {
      const h = hanging[0]
      const detail =
        coach.difficulty === 'advanced' ? 'One of your pieces is vulnerable.'
        : coach.difficulty === 'intermediate' ? `Your ${PIECE_NAME[h.piece]} is under threat.`
        : `Your ${PIECE_NAME[h.piece]} on ${h.square} can be won by ${h.capture.san}.`
      return { text: `${voice(coach, 'warning', rng)} ${detail}`, tone: 'warning' }
    }
  }
  if (coach.suggestBestMoves && bestPv[0] && rng() * 100 < coach.frequency * 0.6) {
    const m = uciToMove(fen, bestPv[0])
    if (m) {
      const detail =
        coach.difficulty === 'beginner' ? `I like ${m.san} here: ${PIECE_NAME[m.piece]} from ${m.from} to ${m.to}.`
        : coach.difficulty === 'intermediate' ? `Look at what your ${PIECE_NAME[m.piece]} on ${m.from} can do.`
        : `Candidate: ${pvToSan(fen, bestPv, 3).join(' ')}.`
      return { text: detail + quip(coach, rng), tone: 'info' }
    }
  }
  return null
}
