import { RATE, type Samples } from '../audio/signal'

/** Chance that can be repeated: the same seed gives the same sound. */
export function dice(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}
export const pickFrom = <T>(chance: () => number, choices: readonly T[]): T => choices[Math.floor(chance() * choices.length)]!

export const empty = (seconds: number): Samples => new Float32Array(Math.max(1, Math.round(seconds * RATE)))

/** Adds a sound into another one at a time, as far as there is room. */
export function add(into: Samples, sound: Samples, at: number, gain = 1): void {
  const start = Math.round(at * RATE)
  const end = Math.min(into.length, start + sound.length)
  for (let i = Math.max(0, start); i < end; i++) into[i]! += sound[i - start]! * gain
}

export const noise = (seconds: number, chance: () => number): Samples => empty(seconds).map(() => chance() * 2 - 1)

/** Keeps what is around a frequency (state variable filter); the frequency may move. */
export function band(sound: Samples, frequency: number | ((time: number) => number), width: number, kind: 'low' | 'band' | 'high' = 'band'): Samples {
  const result = new Float32Array(sound.length)
  let [low, middle] = [0, 0]
  const hz = typeof frequency === 'number' ? () => frequency : frequency
  let g = 0
  for (let i = 0; i < sound.length; i++) {
    if (i % 32 === 0) g = Math.tan((Math.PI * Math.min(hz(i / RATE), RATE * 0.45)) / RATE)
    const scale = 1 / (1 + g * (g + width))
    const high = (sound[i]! - low - (g + width) * middle) * scale
    const nextMiddle = middle + g * high
    const nextLow = low + g * nextMiddle
    result[i] = kind === 'low' ? nextLow : kind === 'high' ? high : nextMiddle * width
    middle = nextMiddle
    low = nextLow
  }
  return result
}

export const shaped = (sound: Samples, gain: (time: number) => number): Samples => sound.map((x, i) => x * gain(i / RATE))

/** A small room, so that notes do not stop dead (Schroeder). */
export function room(sound: Samples, wet = 0.22, tail = 0.8): Samples {
  const result = sound.slice()
  for (const delay of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const size = Math.round(delay * RATE)
    const back = 10 ** ((-3 * delay) / tail)
    const line = new Float32Array(sound.length)
    for (let i = 0; i < sound.length; i++) {
      line[i] = sound[i]! + (i >= size ? line[i - size]! * back : 0)
      if (i >= size) result[i]! += (line[i - size]! * wet) / 2
    }
  }
  return result
}

/** To a usual peak, with soft ends. */
export function finished(sound: Samples, comes = 0.005, goes = 0.05): Samples {
  const peak = sound.reduce((top, x) => Math.max(top, Math.abs(x)), 1e-6)
  const length = sound.length / RATE
  return sound.map((x, i) => ((x * 0.8) / peak) * Math.min(1, i / RATE / comes, (length - i / RATE) / goes))
}
