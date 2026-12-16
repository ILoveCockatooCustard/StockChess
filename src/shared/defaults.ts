// Built-in bots and coaches. They are ordinary data: editing one stores an override
// in the player's save folder, and "reset" removes that override.
import { BOT_SCHEMA_VERSION, COACH_SCHEMA_VERSION, botSchema, coachSchema, ruleSchema, type AbilityRule, type Bot, type Coach } from './schema'

type In<T> = Partial<T> & Record<string, unknown>
const bot = (b: In<Bot>): Bot => botSchema.parse({ schemaVersion: BOT_SCHEMA_VERSION, createdWith: 'builtin', ...b })
const coach = (c: In<Coach>): Coach => coachSchema.parse({ schemaVersion: COACH_SCHEMA_VERSION, createdWith: 'builtin', ...c })
const rule = (r: In<AbilityRule>): AbilityRule => ruleSchema.parse(r)

export const DEFAULT_BOTS: Bot[] = [
  bot({
    id: 'evil-rozman', name: 'Evil Rozman', avatar: 'builtin:rozman', startingElo: 1600, personality: 'dramatic', voice: { enabled: true, name: '', pitch: 0.7, rate: 0.95 },
    description: 'A fictional, moustache-twirling chess villain. Check him and he crumbles. Take his queen and you will regret everything.',
    aggressiveness: 65, sacrifice: 25, riskTolerance: 50,
    openings: ['italian', 'vienna', 'caro-kann'],
    abilities: [
      rule({ id: 'checked', name: 'Wounded Pride', sound: 'shatter', trigger: { type: 'playerChecks' }, actions: [{ type: 'decreaseElo', value: 200 }, { type: 'say', text: 'A CHECK?! On ME? My monocle is fogging up!' }] }),
      rule({ id: 'capture', name: 'Villainous Harvest', sound: 'dark', effect: 'shockwave', colour: '#c43b7d', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 150 }] }),
      rule({ id: 'queen', name: 'You Took THE QUEEN', sound: 'thunder', effect: 'lightning', colour: '#f2b632', trigger: { type: 'botLosesQueen' }, actions: [{ type: 'increaseElo', value: 800 }, { type: 'say', text: 'THE QUEEEEN! You have five turns to regret that!' }], duration: { type: 'turns', n: 5 }, priority: 80, stacking: 'refresh' }),
      rule({ id: 'blunder', name: 'Feeding On Blunders', trigger: { type: 'playerBlunder' }, actions: [{ type: 'increaseElo', value: 300 }] }),
      rule({ id: 'final-form', name: 'Final Form', trigger: { type: 'moveNumber', n: 31 }, actions: [{ type: 'unrestricted' }, { type: 'say', text: 'Thirty moves?! ENOUGH. Behold my FINAL FORM!' }], priority: 100, maxActivations: 1, cinematic: 'awakening' })
    ],
    dialogue: {
      greeting: ['Welcome, hero. I have prepared your defeat AND the snacks.', 'Ah, a challenger! Cue the ominous organ music!'],
      givesCheck: ['Check! Dramatic pause. CHECK!'],
      capture: ['Mine! Into the dungeon with it!', 'Delicious. Evil AND delicious.'],
      playerBlunder: ['Oh no. Oh NO. Oh… yes. YES!', 'My evil plan was to wait for exactly that!'],
      playerExcellent: ['Hmph. A good move. I hate it here.'],
      winning: ['The board grows dark. That is my doing.'],
      losing: ['This is all part of the plan. The plan is panic.'],
      win: ['MWAHAHA! Roll the credits!'], loss: ['Impossible! I demand a sequel!'], draw: ['A draw?! The least evil result!']
    }
  }),
  bot({
    id: 'berserker', name: 'The Berserker', avatar: 'builtin:berserker', startingElo: 1000, personality: 'aggressive', voice: { enabled: true, name: '', pitch: 0.5, rate: 1.1 },
    description: 'Every capture fuels the rage. Happily throws pieces at your king.',
    aggressiveness: 90, sacrifice: 85, riskTolerance: 85, thinkTimeMs: 400,
    openings: ['kings-gambit', 'danish', 'scandinavian'],
    abilities: [
      rule({ id: 'bloodlust', name: 'Bloodlust', sound: 'roar', effect: 'embers', colour: '#ff5a2a', trigger: { type: 'botCaptures' }, actions: [{ type: 'increaseElo', value: 100 }] }),
      rule({ id: 'fury', name: 'Cornered Fury', sound: 'horn', effect: 'shake', colour: '#ff5a2a', trigger: { type: 'botLosing', n: 200 }, actions: [{ type: 'setAggressiveness', value: 100 }, { type: 'say', text: 'LOSING? THEN I ATTACK HARDER!' }], duration: { type: 'untilEvent', trigger: { type: 'botWinning', n: 50 } }, stacking: 'ignore' })
    ],
    dialogue: { greeting: ['RAAAGH! Good luck.'], capture: ['SMASH!', 'MORE!'], losesPiece: ['I never liked that piece!'], win: ['VICTORY! FEAST!'], loss: ['A glorious death!'] }
  }),
  bot({
    id: 'coward', name: 'The Coward', avatar: 'builtin:coward', startingElo: 2000, personality: 'timid', voice: { enabled: true, name: '', pitch: 1.6, rate: 1.2 },
    description: 'Technically excellent, emotionally fragile. Give a check and watch the rating fall.',
    aggressiveness: 5, sacrifice: 0, riskTolerance: 60,
    openings: ['london', 'caro-kann', 'slav'],
    abilities: [
      rule({ id: 'panic', name: 'Panic', sound: 'shatter', effect: 'frost', colour: '#7cc7ff', trigger: { type: 'playerChecks' }, actions: [{ type: 'decreaseElo', value: 300 }, { type: 'say', text: 'Eek! Please do not do that!' }] }),
      rule({ id: 'alone', name: 'All Alone', effect: 'frost', colour: '#7cc7ff', trigger: { type: 'botLosesQueen' }, actions: [{ type: 'decreaseElo', value: 500 }, { type: 'say', text: 'My queen! Who will protect me now?' }] })
    ],
    dialogue: { greeting: ['Oh. Hello. We could just agree a draw?'], capture: ['Sorry! Sorry.'], winning: ['Wait, am I… winning?'], win: ['Is it over? Are you angry?'], loss: ['I knew it.'] }
  }),
  bot({
    id: 'sleeping-dragon', name: 'The Sleeping Dragon', avatar: 'builtin:dragon', startingElo: 600, personality: 'mysterious', voice: { enabled: true, name: '', pitch: 0.5, rate: 0.75 },
    description: 'Dozes through the first fifteen moves. On move sixteen it wakes at full Stockfish strength.',
    abilities: [
      rule({ id: 'awaken', name: 'The Dragon Awakens', sound: 'roar', effect: 'embers', colour: '#2ed39a', trigger: { type: 'moveNumber', n: 16 }, actions: [{ type: 'unrestricted' }, { type: 'say', text: 'WHO DARES WAKE ME?' }], priority: 100, maxActivations: 1, cinematic: 'awakening' })
    ],
    dialogue: { greeting: ['Zzz… zzz…'], capture: ['*snore* …nom…'], win: ['Back to sleep.'], loss: ['…a dream. Surely a dream.'] }
  }),
  bot({
    id: 'mirror', name: 'The Mirror', avatar: 'builtin:mirror', startingElo: 1200, personality: 'cold', voice: { enabled: true, name: '', pitch: 1.2, rate: 0.85 },
    description: 'Reflects you. Play well and it sharpens; stumble and it cracks.',
    abilities: [
      rule({ id: 'reflect', name: 'Reflection', sound: 'chime', effect: 'flash', colour: '#9db3d3', trigger: { type: 'playerExcellent' }, actions: [{ type: 'increaseElo', value: 50 }] }),
      rule({ id: 'crack', name: 'Cracked Glass', sound: 'shatter', effect: 'frost', colour: '#9db3d3', trigger: { type: 'playerMistake' }, actions: [{ type: 'decreaseElo', value: 150 }] })
    ],
    dialogue: { greeting: ['I am only as good as you are.'], playerExcellent: ['Clearer.'], playerBlunder: ['Distorted.'], win: ['You defeated yourself.'], loss: ['You surpassed yourself.'] }
  }),
  bot({
    id: 'stockfish-unleashed', name: 'Stockfish Unleashed', avatar: 'builtin:stockfish', startingElo: 3190, unrestricted: true,
    personality: 'cold', thinkTimeMs: 3000, blundersEnabled: false, riskTolerance: 0, sacrifice: 0,
    description: 'The real engine with no limiter and no deliberate errors. Strength depends only on your thinking time, threads and memory settings.',
    dialogue: { greeting: ['Engine ready.'], win: ['As calculated.'], draw: ['Acceptable.'], loss: ['Please report this position.'] }
  })
]

export const DEFAULT_COACHES: Coach[] = [
  coach({ id: 'coach-sunny', name: 'Coach Sunny', avatar: 'builtin:star', personality: 'encouraging', difficulty: 'beginner', strictness: 20, humour: 40, frequency: 80, suggestBestMoves: true, description: 'Endless optimism and clear, simple advice.' }),
  coach({ id: 'coach-oakley', name: 'Oakley', avatar: 'builtin:owl', personality: 'friendly', difficulty: 'beginner', strictness: 40, humour: 30, frequency: 60, description: 'A patient owl who points out danger before it bites.' }),
  coach({ id: 'coach-iron', name: 'Sergeant Iron', avatar: 'builtin:knight', personality: 'strict', difficulty: 'intermediate', strictness: 95, humour: 0, frequency: 80, description: 'Every inaccuracy will be noted.' }),
  coach({ id: 'coach-vex', name: 'Vex', avatar: 'builtin:fox', personality: 'sarcastic', difficulty: 'intermediate', strictness: 60, humour: 100, frequency: 60, description: 'Correct, unhelpfully phrased.' }),
  coach({ id: 'coach-mal', name: 'Professor Malice', avatar: 'builtin:skull', personality: 'evil', difficulty: 'intermediate', strictness: 70, humour: 70, frequency: 50, description: 'Teaches chess for nefarious purposes.' }),
  coach({ id: 'coach-sage', name: 'Grandmaster Sage', avatar: 'builtin:sage', personality: 'grandmaster', difficulty: 'advanced', strictness: 80, humour: 5, frequency: 50, description: 'Few words, concrete lines.' })
]
