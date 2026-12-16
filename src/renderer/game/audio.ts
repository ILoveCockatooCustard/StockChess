// All sound is synthesised at runtime, so there are no audio assets to license.
import type { Settings } from '@shared/schema'

type Wave = OscillatorType
export type Sfx = 'hover' | 'click' | 'back' | 'move' | 'capture' | 'check' | 'powerUp' | 'powerDown' | 'awaken' | 'win' | 'lose' | 'draw' | 'hint' | 'start' | 'error'

class GameAudio {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private music!: GainNode
  private sfx!: GainNode
  private noise!: AudioBuffer
  private musicTimer: ReturnType<typeof setInterval> | null = null
  private bar = 0

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain(); this.music = ctx.createGain(); this.sfx = ctx.createGain()
    const limiter = ctx.createDynamicsCompressor()
    this.music.connect(this.master); this.sfx.connect(this.master); this.master.connect(limiter).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return ctx
  }

  configure(s: Settings): void {
    const ctx = this.ensure()
    // Squared: perceived loudness is closer to linear.
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime((v / 100) ** 2, ctx.currentTime, 0.05)
    set(this.master, s.masterVolume); set(this.music, s.musicVolume); set(this.sfx, s.sfxVolume)
    if (s.musicVolume > 0 && s.masterVolume > 0) this.startMusic(); else this.stopMusic()
  }

  private tone(freq: number, at: number, dur: number, vol: number, type: Wave = 'sine', slideTo?: number, out: GainNode = this.sfx, attack = 0.004): void {
    const ctx = this.ctx!
    const o = ctx.createOscillator(); const g = ctx.createGain()
    const t = ctx.currentTime + at
    o.type = type; o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02)
  }
  private thud(at: number, freq: number, dur: number, vol: number): void {
    const ctx = this.ctx!
    const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain()
    const t = ctx.currentTime + at
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(f).connect(g).connect(this.sfx); s.start(t, Math.random() * 0.5, dur + 0.02)
  }

  play(name: Sfx): void {
    if (!this.ctx) return
    const T = this.tone.bind(this)
    switch (name) {
      case 'hover': T(880, 0, 0.05, 0.03, 'sine'); break
      case 'click': T(320, 0, 0.09, 0.18, 'triangle', 520); this.thud(0, 2400, 0.03, 0.12); break
      case 'back': T(420, 0, 0.1, 0.14, 'triangle', 260); break
      case 'move': this.thud(0, 900, 0.07, 0.9); T(190, 0, 0.09, 0.35, 'sine', 110); break
      case 'capture': this.thud(0, 1500, 0.06, 1); this.thud(0.045, 700, 0.1, 0.9); T(150, 0.02, 0.14, 0.45, 'sine', 70); break
      case 'check': T(660, 0, 0.16, 0.2, 'triangle'); T(880, 0.09, 0.25, 0.2, 'triangle'); break
      case 'powerUp': [220, 330, 440, 660].forEach((f, i) => T(f, i * 0.07, 0.35, 0.13, 'sawtooth', f * 1.5)); this.thud(0.2, 3000, 0.5, 0.2); break
      case 'powerDown': [520, 390, 260].forEach((f, i) => T(f, i * 0.09, 0.3, 0.11, 'sawtooth', f * 0.6)); break
      case 'awaken': T(45, 0, 2.6, 0.7, 'sawtooth', 160, this.sfx, 0.6); T(90, 0.2, 2.4, 0.35, 'square', 240, this.sfx, 0.8); this.thud(1.2, 300, 1.4, 1); [220, 277, 330, 440].forEach((f) => T(f, 1.3, 1.8, 0.12, 'sawtooth', f)); break
      case 'win': [523, 659, 784, 1047].forEach((f, i) => T(f, i * 0.13, 0.7, 0.2, 'triangle')); break
      case 'lose': [392, 330, 262, 196].forEach((f, i) => T(f, i * 0.2, 0.8, 0.18, 'triangle')); break
      case 'draw': T(392, 0, 0.6, 0.18, 'triangle'); T(392, 0.25, 0.7, 0.18, 'triangle'); break
      case 'hint': T(988, 0, 0.3, 0.13); T(1319, 0.08, 0.4, 0.13); break
      case 'start': T(65, 0, 1, 0.6, 'sine', 40); this.thud(0, 200, 0.5, 0.8); [262, 392, 523].forEach((f) => T(f, 0.1, 1.1, 0.12, 'triangle')); break
      case 'error': T(180, 0, 0.18, 0.2, 'square'); break
    }
  }

  // ---------- music: a slow generative minor progression ----------
  private static CHORDS = [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 220], [130.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9]]
  private static SCALE = [440, 523.3, 587.3, 659.3, 784, 880]
  private startMusic(): void {
    if (this.musicTimer) return
    this.playBar()
    this.musicTimer = setInterval(() => this.playBar(), 6000)
  }
  private stopMusic(): void { if (this.musicTimer) clearInterval(this.musicTimer); this.musicTimer = null }
  private playBar(): void {
    const ctx = this.ctx!
    const chord = GameAudio.CHORDS[this.bar++ % GameAudio.CHORDS.length]
    const t = ctx.currentTime
    const f = ctx.createBiquadFilter(); const g = ctx.createGain()
    f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(620, t + 3.5); f.frequency.linearRampToValueAtTime(240, t + 8)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 2.5); g.gain.linearRampToValueAtTime(0.0001, t + 8)
    f.connect(g).connect(this.music)
    for (const freq of chord) for (const detune of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = detune
      const og = ctx.createGain(); og.gain.value = 0.16; o.connect(og).connect(f); o.start(t); o.stop(t + 8.1)
    }
    for (let i = 0; i < 4; i++) if (Math.random() < 0.5)
      this.tone(GameAudio.SCALE[Math.floor(Math.random() * GameAudio.SCALE.length)], i * 1.5 + Math.random() * 0.3, 2.4, 0.05, 'sine', undefined, this.music, 0.02)
  }
}

export const audio = new GameAudio()
