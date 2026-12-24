import type { Samples } from './signal'

const REACH = 16 // input samples on each side

/**
 * The sound at another rate, with a windowed-sinc low-pass; `step` is how many samples of it one new sample covers.
 * A part of the result can be asked for, so that a long sound need not be held twice; parts join exactly.
 */
export function resampled(sound: Samples, step: number, from = 0, to = Math.floor(sound.length / step)): Samples {
  const cutoff = 0.92 * Math.min(1, 1 / step)
  const out = new Float32Array(Math.max(0, to - from))
  for (let i = 0; i < out.length; i++) {
    const centre = (from + i) * step
    let sum = 0
    let weight = 0
    for (let j = Math.ceil(centre - REACH); j <= centre + REACH; j++) {
      const t = j - centre
      const x = Math.PI * t * cutoff
      const w = (t === 0 ? 1 : Math.sin(x) / x) * (0.5 + 0.5 * Math.cos((Math.PI * t) / (REACH + 1)))
      sum += (sound[j] ?? 0) * w
      weight += w
    }
    out[i] = sum / weight
  }
  return out
}
