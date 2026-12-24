/** Small signal toolbox. Every sound in the domain is mono, 24 kHz, in [-1, 1]. */
export const RATE = 24_000

export type Samples = Float32Array<ArrayBuffer>

export const seconds = (sound: Samples) => sound.length / RATE
export const silence = (duration: number): Samples => new Float32Array(Math.max(0, Math.round(duration * RATE)))
export const decibels = (power: number) => 10 * Math.log10(power + 1e-12)

export function meanSquare(sound: Samples, from = 0, to = sound.length): number {
  let sum = 0
  for (let i = from; i < to; i++) sum += sound[i]! * sound[i]!
  return sum / Math.max(1, to - from)
}

/** Level in dB of each whole block of `size` samples. */
export function levels(sound: Samples, size: number): number[] {
  return Array.from({ length: Math.floor(sound.length / size) }, (_, i) => decibels(meanSquare(sound, i * size, (i + 1) * size)))
}

export function percentile(values: readonly number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (sorted.length - 1) * share
  const low = Math.floor(at)
  return sorted[low]! + (sorted[Math.ceil(at)]! - sorted[low]!) * (at - low)
}

export const median = (values: readonly number[]) => percentile(values, 0.5)

/** In-place radix-2 FFT; the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j]!, re[i]!]
      ;[im[i], im[j]] = [im[j]!, im[i]!]
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2
    const stepRe = Math.cos((2 * Math.PI) / size)
    const stepIm = -Math.sin((2 * Math.PI) / size)
    for (let start = 0; start < n; start += size) {
      let wRe = 1
      let wIm = 0
      for (let a = start; a < start + half; a++) {
        const b = a + half
        const xRe = re[b]! * wRe - im[b]! * wIm
        const xIm = re[b]! * wIm + im[b]! * wRe
        re[b] = re[a]! - xRe
        im[b] = im[a]! - xIm
        re[a]! += xRe
        im[a]! += xIm
        ;[wRe, wIm] = [wRe * stepRe - wIm * stepIm, wRe * stepIm + wIm * stepRe]
      }
    }
  }
}

/** Cuts the silence at both ends, leaving a breath before and after. */
export function trim(sound: Samples, threshold = 0.01): Samples {
  const first = sound.findIndex((x) => Math.abs(x) > threshold)
  if (first < 0) return sound
  const last = sound.findLastIndex((x) => Math.abs(x) > threshold)
  return sound.slice(Math.max(0, first - RATE / 40), last + RATE / 12)
}

export function concat(parts: readonly Samples[]): Samples {
  const whole = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
