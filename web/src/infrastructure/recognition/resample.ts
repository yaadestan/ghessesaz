import type { Samples } from '@/domain/audio/signal'

const REACH = 16 // input samples on each side

/** 24 kHz to the recogniser's 16 kHz, with a windowed-sinc low-pass. */
export function to16k(sound: Samples): Samples {
  const cutoff = 0.92 * (16 / 24)
  const out = new Float32Array(Math.floor((sound.length * 2) / 3))
  for (let i = 0; i < out.length; i++) {
    const centre = i * 1.5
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
