import { RATE, type Samples } from '@/domain/audio/signal'

/** A voice-like sound: a pulse train with harmonics, four syllables a second. */
export function voice(duration: number, pitch: number | ((t: number) => number)): Samples {
  const sound = new Float32Array(Math.round(duration * RATE))
  let phase = 0
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE
    phase += (typeof pitch === 'number' ? pitch : pitch(t)) / RATE
    const syllable = Math.max(0, Math.sin(Math.PI * 4 * t)) ** 2
    let x = 0
    for (let h = 1; h <= 12; h++) x += Math.sin(2 * Math.PI * h * phase) / h
    sound[i] = 0.2 * syllable * x
  }
  return sound
}

/** Steady noise; the same for the same length. */
export function hiss(duration: number, level = 0.03): Samples {
  let state = 7
  return new Float32Array(Math.round(duration * RATE)).map(() => {
    state = (state * 48271) % 2147483647
    return level * ((2 * state) / 2147483647 - 1)
  })
}
