// First-launch introduction. The examples run the real rule engine on a real bot.
import { useState, type ReactNode } from 'react'
import { DEFAULT_BOTS } from '@shared/defaults'
import { effective, initialAbilityState, processEvents, type GameEvent, type RuleContext } from '@shared/rules'
import { NATIVE_ELO_MIN } from '@shared/schema'
import { useStore } from '../store'
import { audio } from '../game/audio'
import { Avatar, LogoMark } from '../ui/art'
import { AvatarPicker, Button, Field, Slider } from '../ui/controls'
import { announce, EffectLayer } from '../ui/hud'
import { blankBot } from './Bots'

const ROZMAN = DEFAULT_BOTS.find((b) => b.id === 'evil-rozman')!
const CTX: RuleContext = { evalCp: 0, moveNumber: 12, botTime: null, playerTime: null, materialBalance: 0, hintsUsed: 0, playerStreak: 0, nowMs: 0 }
const STEPS = ['Welcome', 'Strength', 'Abilities', 'Rules', 'Ready'] as const

function StrengthDemo() {
  const [elo, setElo] = useState(800)
  return (
    <>
      <p>Every bot has an Elo rating. Higher is stronger. <b>Classic bots</b> keep their rating for the whole match. <b>Ability bots</b> can change it while you play.</p>
      <Slider label="Example Elo" min={100} max={3190} step={10} value={elo} onChange={setElo} />
      <p className="notice" data-testid="tutorial-elo">{elo < NATIVE_ELO_MIN
        ? 'Below 1320, the rating is simulated: StockChess evaluates every move with Stockfish and picks weaker ones more often. It is approximate.'
        : 'From 1320 up, Stockfish limits its own strength. These are engine ratings and do not match any website or federation.'}</p>
      <p>Bots can also be unrestricted. Then you face Stockfish with nothing held back.</p>
    </>
  )
}

function AbilityDemo() {
  const [state, setState] = useState(initialAbilityState)
  const [last, setLast] = useState('Try both buttons.')
  const [fx, setFx] = useState<{ id: number; effect: NonNullable<ReturnType<typeof announce>> } | null>(null)
  const eff = effective(ROZMAN, state)
  const fire = (events: GameEvent[]) => {
    const r = processEvents(ROZMAN, state, events, CTX)
    setState(r.state)
    const a = r.log.findLast((x) => x.kind === 'activated')
    if (!a) return setLast('His rating settles again.')
    setLast(`${a.ruleName}: ${a.says[0] ?? 'his rating changed.'}`)
    const effect = announce(a)
    if (effect) setFx({ id: Date.now(), effect })
  }
  return (
    <>
      <p>Abilities change how a bot really plays while the match is running. This is Evil Rozman. Check him and he loses confidence. Take his queen and he is furious for five moves.</p>
      <div className="tutorial-demo"><Avatar src={ROZMAN.avatar} /><div><strong data-testid="tutorial-demo-elo">{eff.elo} Elo</strong><p>{last}</p></div>{fx && <EffectLayer key={fx.id} {...fx.effect} />}</div>
      <div className="row wrap"><Button testId="tutorial-check" onClick={() => fire([{ type: 'check', by: 'player' }])}>Give check</Button><Button onClick={() => fire([{ type: 'capture', by: 'player', piece: 'q' }])}>Take his queen</Button><Button onClick={() => fire([{ type: 'botMoved' }])}>He plays a move</Button></div>
    </>
  )
}

export function TutorialScreen() {
  const { settings, updateSettings, go, info } = useStore()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(settings.playerName)
  const finish = (then: () => void) => { updateSettings({ tutorialDone: true, ...(name.trim() ? { playerName: name.trim() } : {}) }); then() }
  const pages: Record<(typeof STEPS)[number], { title: string; body: ReactNode }> = {
    Welcome: { title: 'Welcome to StockChess', body: <>
      <p>Your opponents here have tempers and weaknesses, and they are all played by the real Stockfish engine. What should they call you?</p>
      <Field label="Your name"><input type="text" aria-label="Your name" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Your avatar"><AvatarPicker value={settings.playerAvatar} onChange={(playerAvatar) => updateSettings({ playerAvatar })} /></Field></> },
    Strength: { title: 'How strong is a bot?', body: <StrengthDemo /> },
    Abilities: { title: 'Bots react to you', body: <AbilityDemo /> },
    Rules: { title: 'Build your own', body: <>
      <p>In the bot creator you choose a name, strength, style, mistakes, dialogue and a voice. For a classic bot, that is all. For an ability bot, you then add abilities. Each ability is one sentence with four parts:</p>
      <div className="tutorial-rule">
        <div className="block block-when"><b>WHEN</b><div>the player gives check</div></div><div className="block block-if"><b>IF</b><div>the move number is at least 10</div></div>
        <div className="block block-then"><b>THEN</b><div>increase Elo by 400</div></div><div className="block block-for"><b>FOR</b><div>3 turns</div></div>
      </div>
      <p>You can leave IF empty. The Test tab of the bot creator lets you trigger every event by hand, so you can see what your bot will do before you face it.</p></> },
    Ready: { title: `Good luck, ${name.trim() || settings.playerName}`, body: <>
      <p>Matches are saved after every move. If you close the game, choose Continue on the main menu.</p>
      <p>A coach can explain your mistakes, and every finished match can be analysed. You can read this introduction again under How to play.</p>
      <div className="row wrap"><Button kind="primary" testId="tutorial-play" onClick={() => finish(() => go({ name: 'play' }))}>Play a match</Button><Button onClick={() => finish(() => go({ name: 'bot-editor', bot: blankBot(info?.version ?? 'unknown') }))}>Create a bot</Button><Button onClick={() => finish(() => go({ name: 'menu' }))}>Main menu</Button></div></> }
  }
  const page = pages[STEPS[step]]
  const last = step === STEPS.length - 1
  const turn = (n: number) => { audio.play('whoosh'); setStep(n) }
  return (
    <section className="tutorial" data-testid="tutorial">
      <header><LogoMark className="menu-mark" /><ol>{STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>{s}</li>)}</ol></header>
      <article key={step}><h1>{page.title}</h1>{page.body}</article>
      <footer>
        {!last && <Button testId="tutorial-skip" onClick={() => finish(() => go({ name: 'menu' }))}>Skip</Button>}
        {step > 0 && <Button sfx="back" onClick={() => turn(step - 1)}>Back</Button>}
        {!last && <Button kind="primary" testId="tutorial-next" onClick={() => turn(step + 1)}>Next</Button>}
      </footer>
    </section>
  )
}
