// Single source of truth for every persisted or imported structure.
// Everything that crosses a trust boundary (disk, import, IPC) is parsed here.
import { z } from 'zod'

/** Versioned independently of the application version. */
export const BOT_SCHEMA_VERSION = 1
export const COACH_SCHEMA_VERSION = 1
export const SAVE_SCHEMA_VERSION = 1

export const ELO_MIN = 100
export const ELO_MAX = 3190
/** Lowest rating Stockfish 17.1 supports natively through UCI_Elo. */
export const NATIVE_ELO_MIN = 1320

const text = (max: number) => z.string().max(max)
const pct = (d: number) => z.number().min(0).max(100).default(d)
const elo = z.number().int().min(ELO_MIN).max(ELO_MAX)
export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)

export const BUILTIN_AVATARS = [
  'rozman', 'berserker', 'coward', 'dragon', 'mirror', 'stockfish', 'robot', 'owl',
  'knight', 'queen', 'skull', 'fox', 'sage', 'star'
] as const

/** Either "builtin:<name>" or a small raster data URL. SVG is rejected: it can carry script. */
export const avatarSchema = z.union([
  z.enum(BUILTIN_AVATARS.map((a) => `builtin:${a}`) as [string, ...string[]]),
  z.string().max(700_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
])

export const PERSONALITIES = ['neutral', 'dramatic', 'aggressive', 'timid', 'cold', 'friendly', 'arrogant', 'mysterious'] as const
export const personalitySchema = z.enum(PERSONALITIES)

export const DIALOGUE_EVENTS = [
  'greeting', 'checked', 'givesCheck', 'capture', 'losesPiece', 'losesQueen',
  'playerBlunder', 'playerExcellent', 'winning', 'losing', 'win', 'loss', 'draw'
] as const
export type DialogueEvent = (typeof DIALOGUE_EVENTS)[number]
export const dialogueSchema = z.partialRecord(z.enum(DIALOGUE_EVENTS), z.array(text(200)).max(20))

// ---------- Ability rules ----------
export const TRIGGER_TYPES = [
  'matchStart', 'playerChecks', 'botChecks', 'playerCaptures', 'botCaptures', 'pieceCaptured',
  'playerLosesQueen', 'botLosesQueen', 'promotion', 'castling', 'playerBlunder', 'playerMistake',
  'playerExcellent', 'playerStreak', 'moveNumber', 'botWinning', 'botLosing', 'evalSwing',
  'playerLowTime', 'botLowTime', 'playerHint', 'everyTurns'
] as const
export type TriggerType = (typeof TRIGGER_TYPES)[number]

export const triggerSchema = z.object({
  type: z.enum(TRIGGER_TYPES),
  /** Number parameter: move number, centipawns, seconds, streak length or turn interval. */
  n: z.number().min(0).max(10_000).optional(),
  /** Whose piece / whose action. */
  by: z.enum(['player', 'bot', 'any']).optional(),
  piece: z.enum(['p', 'n', 'b', 'r', 'q']).optional()
})
export type Trigger = z.infer<typeof triggerSchema>

export const CONDITION_METRICS = [
  'botElo', 'evaluation', 'moveNumber', 'botTime', 'playerTime', 'materialBalance', 'hintsUsed', 'playerStreak', 'activeAbilities'
] as const
export const conditionSchema = z.object({
  metric: z.enum(CONDITION_METRICS),
  op: z.enum(['<', '<=', '=', '>=', '>']),
  value: z.number().min(-10_000).max(10_000)
})
export type Condition = z.infer<typeof conditionSchema>

export const ACTION_TYPES = [
  'increaseElo', 'decreaseElo', 'setElo', 'unrestricted', 'increaseBlunder', 'decreaseBlunder',
  'disableBlunders', 'setAggressiveness', 'setThinkTime', 'activateAbility', 'setPersonality',
  'say', 'setAvatar', 'reset'
] as const
export type ActionType = (typeof ACTION_TYPES)[number]
export const actionSchema = z.object({
  type: z.enum(ACTION_TYPES),
  value: z.number().min(0).max(60_000).optional(),
  text: text(200).optional(),
  ruleId: idSchema.optional(),
  personality: personalitySchema.optional(),
  avatar: avatarSchema.optional()
})
export type Action = z.infer<typeof actionSchema>

export const durationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('nextMove') }),
  z.object({ type: z.literal('turns'), n: z.number().int().min(1).max(500) }),
  z.object({ type: z.literal('seconds'), n: z.number().min(1).max(36_000) }),
  z.object({ type: z.literal('untilEvent'), trigger: triggerSchema }),
  z.object({ type: z.literal('permanent') })
])
export type Duration = z.infer<typeof durationSchema>

export const ruleSchema = z.object({
  id: idSchema,
  name: text(60).default('Ability'),
  enabled: z.boolean().default(true),
  trigger: triggerSchema,
  conditionMode: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(conditionSchema).max(10).default([]),
  actions: z.array(actionSchema).min(1).max(10),
  duration: durationSchema.default({ type: 'permanent' }),
  /** Own moves that must pass before the rule may fire again. */
  cooldown: z.number().int().min(0).max(500).default(0),
  /** 0 = unlimited. */
  maxActivations: z.number().int().min(0).max(1000).default(0),
  stacking: z.enum(['stack', 'refresh', 'ignore']).default('stack'),
  priority: z.number().int().min(0).max(100).default(50),
  /** Optional full-screen cinematic. */
  cinematic: z.enum(['none', 'awakening']).default('none')
})
export type AbilityRule = z.infer<typeof ruleSchema>

// ---------- Bots ----------
export const botSchema = z
  .object({
    schemaVersion: z.literal(BOT_SCHEMA_VERSION),
    createdWith: text(40).default('unknown'),
    id: idSchema,
    name: z.string().trim().min(1).max(40),
    avatar: avatarSchema.default('builtin:robot'),
    description: text(400).default(''),
    startingElo: elo,
    minElo: elo.default(ELO_MIN),
    maxElo: elo.default(ELO_MAX),
    unrestricted: z.boolean().default(false),
    thinkTimeMs: z.number().int().min(50).max(60_000).default(700),
    aggressiveness: pct(50),
    personality: personalitySchema.default('neutral'),
    openings: z.array(text(40)).max(40).default([]),
    blundersEnabled: z.boolean().default(true),
    blunderProbability: pct(0),
    mistakeProbability: pct(0),
    inaccuracyProbability: pct(0),
    /** Largest deliberate evaluation loss, in centipawns. */
    maxSeverity: z.number().int().min(50).max(2000).default(900),
    riskTolerance: pct(30),
    sacrifice: pct(10),
    dialogue: dialogueSchema.default({}),
    abilities: z.array(ruleSchema).max(40).default([])
  })
  .refine((b) => b.minElo <= b.maxElo, { message: 'Minimum Elo must not exceed maximum Elo', path: ['minElo'] })
  .refine((b) => new Set(b.abilities.map((a) => a.id)).size === b.abilities.length, {
    message: 'Ability ids must be unique',
    path: ['abilities']
  })
export type Bot = z.infer<typeof botSchema>

// ---------- Coaches ----------
export const COACH_PERSONALITIES = ['friendly', 'strict', 'sarcastic', 'evil', 'encouraging', 'grandmaster'] as const
export const COACH_LINE_EVENTS = ['greeting', 'praise', 'criticism', 'warning', 'win', 'loss'] as const
export const coachSchema = z.object({
  schemaVersion: z.literal(COACH_SCHEMA_VERSION),
  createdWith: text(40).default('unknown'),
  id: idSchema,
  name: z.string().trim().min(1).max(40),
  avatar: avatarSchema.default('builtin:owl'),
  description: text(400).default(''),
  personality: z.enum(COACH_PERSONALITIES).default('friendly'),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('beginner'),
  strictness: pct(50),
  humour: pct(30),
  frequency: pct(60),
  suggestBestMoves: z.boolean().default(false),
  warnHanging: z.boolean().default(true),
  warnMate: z.boolean().default(true),
  explainMistakes: z.boolean().default(true),
  dialogue: z.partialRecord(z.enum(COACH_LINE_EVENTS), z.array(text(200)).max(20)).default({})
})
export type Coach = z.infer<typeof coachSchema>

// ---------- Settings ----------
export const BOARD_THEMES = ['emerald', 'charcoal', 'walnut', 'ice', 'royal'] as const
export const PIECE_THEMES = ['ivory', 'emerald', 'ember', 'geometric'] as const
export const RESOLUTIONS = ['1280x720', '1366x768', '1600x900', '1920x1080', '2560x1440'] as const
export const settingsSchema = z.object({
  masterVolume: pct(80),
  musicVolume: pct(35),
  sfxVolume: pct(80),
  resolution: z.enum(RESOLUTIONS).default('1280x720'),
  fullscreen: z.boolean().default(false),
  fpsLimit: z.union([z.literal(30), z.literal(60), z.literal(120), z.literal(0)]).default(60),
  animationQuality: z.enum(['off', 'low', 'high']).default('high'),
  boardTheme: z.enum(BOARD_THEMES).default('emerald'),
  pieceTheme: z.enum(PIECE_THEMES).default('ivory'),
  engineThreads: z.number().int().min(1).max(256).default(2),
  engineHashMb: z.number().int().min(16).max(4096).default(64),
  maxThinkMs: z.number().int().min(100).max(60_000).default(5000),
  engineId: text(64).default('stockfish-17.1'),
  updateChannel: z.enum(['stable', 'beta']).default('stable'),
  autoCheckUpdates: z.boolean().default(false),
  skippedVersion: text(40).default('')
})
export type Settings = z.infer<typeof settingsSchema>
export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({})

// ---------- Match history ----------
export const evalSchema = z.object({ cp: z.number().optional(), mate: z.number().optional() })
/** Always from White's point of view. mate > 0 means White mates. */
export type Eval = z.infer<typeof evalSchema>

export const activationSchema = z.object({
  side: z.enum(['w', 'b']),
  ruleId: text(64),
  ruleName: text(60),
  ply: z.number().int(),
  eloBefore: z.number(),
  eloAfter: z.number(),
  unrestricted: z.boolean(),
  kind: z.enum(['activated', 'expired'])
})
export type Activation = z.infer<typeof activationSchema>

export const MOVE_CLASSES = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'] as const
export type MoveClass = (typeof MOVE_CLASSES)[number]

export const moveAnalysisSchema = z.object({
  evalAfter: evalSchema,
  cls: z.enum(MOVE_CLASSES),
  accuracy: z.number(),
  best: text(10).optional(),
  bestSan: text(12).optional(),
  missed: z.boolean().default(false)
})
export type MoveAnalysis = z.infer<typeof moveAnalysisSchema>

export const matchSchema = z.object({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  createdWith: text(40),
  id: idSchema,
  date: text(40),
  mode: z.enum(['play', 'battle', 'import']),
  white: z.object({ name: text(80), avatar: avatarSchema, kind: z.enum(['human', 'bot']), startElo: z.number().optional(), endElo: z.number().optional() }),
  black: z.object({ name: text(80), avatar: avatarSchema, kind: z.enum(['human', 'bot']), startElo: z.number().optional(), endElo: z.number().optional() }),
  result: z.enum(['1-0', '0-1', '1/2-1/2', '*']),
  reason: text(80),
  timeControl: text(20).default('-'),
  startFen: text(100).optional(),
  moves: z.array(z.object({ san: text(12), uci: text(6), whiteElo: z.number().optional(), blackElo: z.number().optional() })).max(2000),
  activations: z.array(activationSchema).max(5000).default([]),
  analysis: z.array(moveAnalysisSchema).max(2000).optional()
})
export type MatchRecord = z.infer<typeof matchSchema>

export const botStatsSchema = z.object({
  name: text(40), avatar: avatarSchema,
  wins: z.number().int(), losses: z.number().int(), draws: z.number().int(),
  activations: z.number().int(), tournamentsWon: z.number().int().default(0)
})
export type BotStats = z.infer<typeof botStatsSchema>
export const leaderboardSchema = z.record(idSchema, botStatsSchema)
export type Leaderboard = z.infer<typeof leaderboardSchema>

export const newId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
