// All sound is synthesised at runtime, so there are no audio assets to license.
import type { AbilitySound, MusicTrack, Settings } from '@shared/schema'

type Wave = OscillatorType
type Bus = 'music' | 'sfx' | 'ui' | 'ability'
export type Sfx = 'hover' | 'click' | 'back' | 'move' | 'capture' | 'check' | 'awaken' | 'win' | 'lose' | 'draw' | 'hint' | 'start' | 'error' | 'whoosh'
export type Scene = 'menu' | 'match'

interface Track {
  /** Seconds per bar. */
  bar: number
  chords: number[][]
  scale: number[]
  pad: Wave
  padVolume: number
  /** Low-pass range of the pad in hertz. */
  filter: [number, number]
  lead: Wave
  /** Scale steps played across the bar; null rests, 'r' picks a random step. */
  pattern: (number | 'r' | null)[]
  leadVolume: number
  leadLength: number
  /** Beats of the bar with a low drum. */
  drums?: number[]
}
const TRACKS: Record<Exclude<MusicTrack, 'none'>, Track> = {
  emerald: { bar: 6, chords: [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 220], [130.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9]], scale: [440, 523.3, 587.3, 659.3, 784, 880], pad: 'sawtooth', padVolume: 0.22, filter: [260, 620], lead: 'sine', pattern: ['r', null, 'r', 'r'], leadVolume: 0.05, leadLength: 2.4 },
  midnight: { bar: 8, chords: [[73.4, 110, 146.8, 174.6], [58.3, 87.3, 116.5, 146.8], [65.4, 98, 130.8, 155.6], [55, 82.4, 110, 138.6]], scale: [293.7, 349.2, 392, 440, 523.3, 587.3], pad: 'triangle', padVolume: 0.34, filter: [180, 420], lead: 'triangle', pattern: ['r', null, null, 'r', null], leadVolume: 0.035, leadLength: 3.4 },
  clockwork: { bar: 4, chords: [[82.4, 123.5, 164.8], [98, 146.8, 196], [73.4, 110, 146.8], [61.7, 92.5, 123.5]], scale: [329.6, 392, 493.9, 587.3, 659.3, 784], pad: 'sawtooth', padVolume: 0.1, filter: [200, 380], lead: 'triangle', pattern: [0, 2, 1, 3, 0, 4, 1, 2], leadVolume: 0.05, leadLength: 0.35, drums: [0, 0.5] },
  march: { bar: 4, chords: [[65.4, 98, 130.8, 155.6], [51.9, 77.8, 103.8, 130.8], [77.8, 116.5, 155.6, 196], [58.3, 87.3, 116.5, 146.8]], scale: [261.6, 311.1, 349.2, 392, 466.2, 523.3], pad: 'sawtooth', padVolume: 0.17, filter: [300, 900], lead: 'sawtooth', pattern: [0, null, 1, 3, null, 2, 1, null], leadVolume: 0.025, leadLength: 0.6, drums: [0, 0.25, 0.5, 0.625, 0.75] },
  embers: { bar: 7, chords: [[98, 146.8, 196, 246.9], [82.4, 123.5, 164.8, 196], [65.4, 98, 130.8, 164.8], [73.4, 110, 146.8, 185]], scale: [392, 440, 493.9, 587.3, 659.3, 784], pad: 'sine', padVolume: 0.5, filter: [500, 1200], lead: 'sine', pattern: ['r', 'r', null, 'r', null, 'r'], leadVolume: 0.06, leadLength: 1.8 }
}

class GameAudio {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private bus!: Record<Bus, GainNode>
  private noise!: AudioBuffer
  private musicTimer: ReturnType<typeof setInterval> | null = null
  /** Each tune has its own gain, so changing tracks is a cross-fade. */
  private tune: GainNode | null = null
  private playing: MusicTrack = 'none'
  private bar = 0
  private scene: Scene = 'menu'
  private settings: Settings | null = null

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain()
    this.bus = { music: ctx.createGain(), sfx: ctx.createGain(), ui: ctx.createGain(), ability: ctx.createGain() }
    Object.values(this.bus).forEach((b) => b.connect(this.master))
    this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return ctx
  }

  configure(s: Settings): void {
    const ctx = this.ensure()
    this.settings = s
    // Squared: perceived loudness is closer to linear.
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime((v / 100) ** 2, ctx.currentTime, 0.05)
    set(this.master, s.masterVolume); set(this.bus.music, s.musicVolume); set(this.bus.sfx, s.sfxVolume)
    set(this.bus.ui, s.uiVolume); set(this.bus.ability, s.abilityVolume)
    this.updateMusic()
  }

  setScene(scene: Scene): void { if (scene !== this.scene) { this.scene = scene; this.updateMusic() } }

  private tone(freq: number, at: number, dur: number, vol: number, type: Wave, slideTo: number | undefined, out: GainNode, attack = 0.004): void {
    const ctx = this.ctx!
    const o = ctx.createOscillator(); const g = ctx.createGain()
    const t = ctx.currentTime + at
    o.type = type; o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02)
  }
  private thud(at: number, freq: number, dur: number, vol: number, out: GainNode, slideTo?: number): void {
    const ctx = this.ctx!
    const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain()
    const t = ctx.currentTime + at
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = 1.2
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02)
  }

  play(name: Sfx): void {
    if (!this.ctx) return
    const out = this.bus[name === 'hover' || name === 'click' || name === 'back' || name === 'error' || name === 'whoosh' ? 'ui' : name === 'awaken' ? 'ability' : 'sfx']
    const T = (f: number, at: number, dur: number, vol: number, type: Wave = 'sine', to?: number, attack?: number) => this.tone(f, at, dur, vol, type, to, out, attack)
    const N = (at: number, f: number, dur: number, vol: number, to?: number) => this.thud(at, f, dur, vol, out, to)
    switch (name) {
      case 'hover': T(880, 0, 0.05, 0.05); break
      case 'click': T(320, 0, 0.09, 0.3, 'triangle', 520); N(0, 2400, 0.03, 0.2); break
      case 'back': T(420, 0, 0.1, 0.24, 'triangle', 260); break
      case 'whoosh': N(0, 500, 0.35, 0.3, 2600); break
      case 'move': N(0, 900, 0.07, 0.9); T(190, 0, 0.09, 0.35, 'sine', 110); break
      case 'capture': N(0, 1500, 0.06, 1); N(0.045, 700, 0.1, 0.9); T(150, 0.02, 0.14, 0.45, 'sine', 70); break
      case 'check': T(660, 0, 0.16, 0.2, 'triangle'); T(880, 0.09, 0.25, 0.2, 'triangle'); break
      case 'awaken': T(45, 0, 2.6, 0.7, 'sawtooth', 160, 0.6); T(90, 0.2, 2.4, 0.35, 'square', 240, 0.8); N(1.2, 300, 1.4, 1); [220, 277, 330, 440].forEach((f) => T(f, 1.3, 1.8, 0.12, 'sawtooth')); break
      case 'win': [523, 659, 784, 1047].forEach((f, i) => T(f, i * 0.13, 0.7, 0.2, 'triangle')); break
      case 'lose': [392, 330, 262, 196].forEach((f, i) => T(f, i * 0.2, 0.8, 0.18, 'triangle')); break
      case 'draw': T(392, 0, 0.6, 0.18, 'triangle'); T(392, 0.25, 0.7, 0.18, 'triangle'); break
      case 'hint': T(988, 0, 0.3, 0.13); T(1319, 0.08, 0.4, 0.13); break
      case 'start': T(65, 0, 1, 0.6, 'sine', 40); N(0, 200, 0.5, 0.8); [262, 392, 523].forEach((f) => T(f, 0.1, 1.1, 0.12, 'triangle')); break
      case 'error': T(180, 0, 0.18, 0.3, 'square'); break
    }
  }

  /** @param up whether the bot became stronger; chooses the sound for 'auto' */
  playAbility(sound: AbilitySound, up: boolean): void {
    if (!this.ctx || sound === 'none') return
    const out = this.bus.ability
    const T = (f: number, at: number, dur: number, vol: number, type: Wave = 'sawtooth', to?: number, attack?: number) => this.tone(f, at, dur, vol, type, to, out, attack)
    const N = (at: number, f: number, dur: number, vol: number, to?: number) => this.thud(at, f, dur, vol, out, to)
    switch (sound) {
      case 'auto':
        if (up) { [220, 330, 440, 660].forEach((f, i) => T(f, i * 0.07, 0.35, 0.13, 'sawtooth', f * 1.5)); N(0.2, 3000, 0.5, 0.2) } else [520, 390, 260].forEach((f, i) => T(f, i * 0.09, 0.3, 0.11, 'sawtooth', f * 0.6))
        break
      case 'power': T(55, 0, 0.9, 0.5, 'sawtooth', 220, 0.2); [330, 440, 554, 660].forEach((f) => T(f, 0.35, 0.7, 0.08)); N(0.35, 2500, 0.5, 0.35); break
      case 'dark': [98, 116.5, 146.8].forEach((f) => T(f, 0, 1.2, 0.18, 'sawtooth', f * 0.94, 0.1)); T(49, 0, 1.3, 0.5, 'sine', 41); break
      case 'horn': [146.8, 220, 293.7].forEach((f) => { T(f, 0, 0.35, 0.14, 'sawtooth', undefined, 0.05); T(f * 1.335, 0.32, 0.9, 0.14, 'sawtooth', undefined, 0.05) }); break
      case 'thunder': N(0, 3200, 0.12, 1); N(0.06, 260, 1.5, 1.4, 70); T(48, 0.05, 1.4, 0.6, 'sine', 28); break
      case 'shatter': N(0, 5200, 0.18, 0.8); [2093, 2637, 3136, 3520, 4186].forEach((f, i) => T(f, 0.03 + i * 0.045, 0.4, 0.05, 'triangle', f * 0.8)); break
      case 'chime': [784, 988, 1175, 1568].forEach((f, i) => T(f, i * 0.09, 1.1, 0.1, 'sine')); break
      case 'roar': T(70, 0, 1.1, 0.5, 'sawtooth', 45, 0.12); T(93, 0, 1, 0.35, 'square', 52, 0.15); N(0, 420, 1.1, 1.1, 180); break
    }
  }

  // ---------- music ----------
  private updateMusic(): void {
    const s = this.settings
    if (!s || !this.ctx) return
    const want: MusicTrack = s.musicVolume > 0 && s.masterVolume > 0 ? (this.scene === 'match' ? s.matchMusic : s.menuMusic) : 'none'
    if (want !== this.playing) this.playTrack(want)
  }
  private playTrack(name: MusicTrack): void {
    const ctx = this.ctx!
    if (this.musicTimer) clearInterval(this.musicTimer)
    this.musicTimer = null
    const old = this.tune
    if (old) { old.gain.setTargetAtTime(0, ctx.currentTime, 0.5); setTimeout(() => old.disconnect(), 4000) }
    this.tune = null
    this.playing = name
    if (name === 'none') return
    const tune = (this.tune = ctx.createGain())
    tune.gain.setValueAtTime(0, ctx.currentTime); tune.gain.setTargetAtTime(1, ctx.currentTime, 0.8)
    tune.connect(this.bus.music)
    this.bar = 0
    const t = TRACKS[name]
    this.playBar(t, tune)
    this.musicTimer = setInterval(() => this.playBar(t, tune), t.bar * 1000)
  }
  private playBar(k: Track, out: GainNode): void {
    const ctx = this.ctx!
    const chord = k.chords[this.bar++ % k.chords.length]
    const t = ctx.currentTime
    const end = t + k.bar * 1.33
    const f = ctx.createBiquadFilter(); const g = ctx.createGain()
    f.type = 'lowpass'; f.frequency.setValueAtTime(k.filter[0], t); f.frequency.linearRampToValueAtTime(k.filter[1], t + k.bar * 0.58); f.frequency.linearRampToValueAtTime(k.filter[0], end)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(k.padVolume, t + k.bar * 0.4); g.gain.linearRampToValueAtTime(0.0001, end)
    f.connect(g).connect(out)
    for (const freq of chord) for (const detune of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = k.pad; o.frequency.value = freq; o.detune.value = detune
      const og = ctx.createGain(); og.gain.value = 0.64 / chord.length; o.connect(og).connect(f); o.start(t); o.stop(end + 0.1)
    }
    const step = k.bar / k.pattern.length
    k.pattern.forEach((p, i) => {
      if (p === null || (p === 'r' && Math.random() < 0.4)) return
      const n = p === 'r' ? Math.floor(Math.random() * k.scale.length) : p
      this.tone(k.scale[n], i * step + (p === 'r' ? Math.random() * 0.3 : 0), k.leadLength, k.leadVolume, k.lead, undefined, out, 0.02)
    })
    k.drums?.forEach((b) => { this.tone(95, b * k.bar, 0.3, 0.22, 'sine', 42, out); this.thud(b * k.bar, 300, 0.08, 0.12, out) })
  }
}

export const audio = new GameAudio()
