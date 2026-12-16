// Bot voices through the operating system's own text-to-speech. Only voices marked as
// local are used, so no line of dialogue ever leaves the computer.
import type { BotVoice, Settings } from '@shared/schema'

const synth = (): SpeechSynthesis | null => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis)

export const localVoices = (): SpeechSynthesisVoice[] => (synth()?.getVoices() ?? []).filter((v) => v.localService)

/** The list is filled in asynchronously. Returns an unsubscribe function. */
export function onVoices(fn: () => void): () => void {
  synth()?.addEventListener('voiceschanged', fn)
  return () => synth()?.removeEventListener('voiceschanged', fn)
}

/** The chosen voice, or a fallback when the bot came from a computer with other voices. */
export function pickVoice(voices: SpeechSynthesisVoice[], name: string): SpeechSynthesisVoice | null {
  return voices.find((v) => v.name === name) ?? voices.find((v) => v.lang.startsWith('en') && v.default) ?? voices.find((v) => v.lang.startsWith('en')) ?? voices[0] ?? null
}

/** Stage directions and symbols that would be read out loud. */
export const spoken = (text: string): string => text.replace(/\*[^*]*\*/g, ' ').replace(/[“”"…_~#<>|\\]/g, ' ').replace(/\s+/g, ' ').trim()

export function say(text: string, voice: BotVoice, s: Pick<Settings, 'masterVolume' | 'voiceVolume'>): boolean {
  const engine = synth()
  const chosen = pickVoice(localVoices(), voice.name)
  const line = spoken(text)
  const volume = (s.masterVolume / 100) * (s.voiceVolume / 100)
  if (!engine || !chosen || !voice.enabled || !line || volume === 0) return false
  // A newer line replaces an unfinished one, so speech never falls behind the game.
  engine.cancel()
  const u = new SpeechSynthesisUtterance(line)
  u.voice = chosen; u.lang = chosen.lang; u.pitch = voice.pitch; u.rate = voice.rate; u.volume = volume
  engine.speak(u)
  return true
}

export const hush = (): void => synth()?.cancel()
