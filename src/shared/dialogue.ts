import type { Bot, DialogueEvent } from './schema'

type Lines = Partial<Record<DialogueEvent, string[]>>

/** Fallback lines, used when a bot has no custom line for an event. */
const PERSONALITY_LINES: Record<Bot['personality'], Lines> = {
  neutral: {
    greeting: ['Good luck.'], checked: ['Check noted.'], playerBlunder: ['Thank you for that.'], playerExcellent: ['Good move.'],
    winning: ['I like my position.'], losing: ['This is difficult.'], win: ['Good game.'], loss: ['Well played.'], draw: ['A fair result.']
  },
  dramatic: {
    greeting: ['The stage is set!'], checked: ['Betrayal!'], givesCheck: ['CHECK! Let it echo!'], capture: ['Another falls!'], losesPiece: ['Nooo! Not that one!'],
    losesQueen: ['My queen! THE TRAGEDY!'], playerBlunder: ['Gasp! What have you done?'], playerExcellent: ['A plot twist!'], winning: ['Destiny favours me!'],
    losing: ['The third act is always darkest!'], win: ['Curtain!'], loss: ['What an ending!'], draw: ['An ambiguous finale!']
  },
  aggressive: {
    greeting: ['Let us fight.'], checked: ['You dare?!'], givesCheck: ['Run!'], capture: ['Crushed!'], losesPiece: ['You will pay for that.'],
    playerBlunder: ['Weak!'], playerExcellent: ['Finally, a fight!'], winning: ['No mercy.'], losing: ['I am not finished!'], win: ['Dominated.'], loss: ['Rematch. Now.'], draw: ['Coward’s result.']
  },
  timid: {
    greeting: ['Please be gentle.'], checked: ['Oh dear, oh dear.'], givesCheck: ['Um… check? Sorry.'], losesPiece: ['I needed that…'],
    losesQueen: ['I want to go home.'], playerBlunder: ['Are you sure? I can look away.'], losing: ['I knew this would happen.'], win: ['Really? Me?'], loss: ['That is fair.'], draw: ['Phew.']
  },
  cold: {
    greeting: ['Begin.'], checked: ['Irrelevant.'], capture: ['Removed.'], playerBlunder: ['Error detected.'], playerExcellent: ['Adequate.'], winning: ['Outcome converging.'],
    losing: ['Recalculating.'], win: ['Expected.'], loss: ['Anomalous.'], draw: ['Equilibrium.']
  },
  friendly: {
    greeting: ['Hi! Have fun!'], checked: ['Ooh, nice check!'], givesCheck: ['Check! Watch out!'], playerBlunder: ['Happens to everyone!'], playerExcellent: ['Wow, great move!'],
    losing: ['You are playing really well!'], win: ['Good game! Again?'], loss: ['You earned it!'], draw: ['Well matched!']
  },
  arrogant: {
    greeting: ['I will try to go easy on you.'], checked: ['Cute.'], capture: ['Naturally.'], playerBlunder: ['Predictable.'], playerExcellent: ['Lucky.'],
    winning: ['As if there were any doubt.'], losing: ['I am merely giving you hope.'], win: ['Obviously.'], loss: ['The sun was in my eyes.'], draw: ['I let you have that.']
  },
  mysterious: {
    greeting: ['We have played before…'], checked: ['It was foretold.'], capture: ['One less shadow.'], playerBlunder: ['The stars dimmed.'], playerExcellent: ['You see further than most.'],
    winning: ['The pattern closes.'], losing: ['Not all is as it seems.'], win: ['It is done.'], loss: ['Until the next cycle.'], draw: ['Balance.']
  }
}

/** Chance that a bot comments. Openers and endings always speak. */
const CHANCE: Partial<Record<DialogueEvent, number>> = { capture: 0.35, losesPiece: 0.35, playerExcellent: 0.2, checked: 0.7, givesCheck: 0.6 }

const DRAW_LINES: Partial<Record<Bot['personality'], Record<'accept' | 'decline' | 'offer', string>>> = {
  dramatic: { accept: 'A draw! Let the curtain fall on both of us!', decline: 'A draw? In MY theatre? Never!', offer: 'Shall we end in glorious stalemate? I offer a draw!' },
  aggressive: { accept: 'Fine. This time.', decline: 'No. Fight!', offer: 'Enough. Draw?' },
  timid: { accept: 'Oh, yes please!', decline: 'Um… I think I might be winning. Sorry.', offer: 'Could we maybe… agree a draw?' },
  cold: { accept: 'Accepted.', decline: 'Declined.', offer: 'A draw is the expected result. Agree?' },
  friendly: { accept: 'Sure, good game!', decline: 'Let us play a bit more!', offer: 'This is very even. Draw?' },
  arrogant: { accept: 'I will allow it.', decline: 'You wish.', offer: 'I shall be generous: a draw.' },
  mysterious: { accept: 'The scales rest.', decline: 'The path is not finished.', offer: 'Balance calls. A draw?' }
}
export const drawLine = (personality: Bot['personality'], kind: 'accept' | 'decline' | 'offer'): string =>
  DRAW_LINES[personality]?.[kind] ?? { accept: 'Agreed. A draw.', decline: 'I would rather play on.', offer: 'I offer a draw.' }[kind]

export function botLine(bot: Bot, personality: Bot['personality'], event: DialogueEvent, rng: () => number = Math.random): string | null {
  if (rng() > (CHANCE[event] ?? 1)) return null
  const custom = bot.dialogue[event]?.filter((l) => l.trim())
  const lines = custom?.length ? custom : PERSONALITY_LINES[personality][event]
  return lines?.length ? lines[Math.floor(rng() * lines.length)] : null
}
