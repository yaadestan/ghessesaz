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

/** Turns as complex numbers for every size of the FFT: worked out once. */
const twiddles = new Map<number, { re: Float64Array; im: Float64Array }>()
function twiddlesFor(size: number) {
  const known = twiddles.get(size)
  if (known) return known
  const turn = (i: number) => (2 * Math.PI * i) / size
  const made = { re: Float64Array.from({ length: size / 2 }, (_, i) => Math.cos(turn(i))), im: Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin(turn(i))) }
  twiddles.set(size, made)
  return made
}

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
    const turns = twiddlesFor(size)
    for (let start = 0; start < n; start += size) {
      for (let i = 0; i < half; i++) {
        const a = start + i
        const b = a + half
        const wRe = turns.re[i]!
        const wIm = turns.im[i]!
        const xRe = re[b]! * wRe - im[b]! * wIm
        const xIm = re[b]! * wIm + im[b]! * wRe
        re[b] = re[a]! - xRe
        im[b] = im[a]! - xIm
        re[a]! += xRe
        im[a]! += xIm
      }
    }
  }
}

/** The quietest moment around a time, in seconds: where one word ends and the next begins. */
export function quietest(sound: Samples, around: number, reach: number): number {
  const block = RATE / 200
  const from = Math.max(0, Math.round(((around - reach) * RATE) / block))
  const to = Math.min(Math.floor(sound.length / block), Math.round(((around + reach) * RATE) / block))
  let best = Math.min(Math.max(from, Math.round((around * RATE) / block)), Math.max(from, to - 1))
  const power = (i: number) => meanSquare(sound, Math.max(0, (i - 1) * block), Math.min(sound.length, (i + 2) * block))
  for (let i = from; i < to; i++) if (power(i) < power(best)) best = i
  return ((best + 0.5) * block) / RATE
}

const abrupt = new WeakMap<Samples, number>()
/** How abruptly a sound begins, from 0 to 1: speech starts from silence, and a loud first moment means that its first letter is cut into. */
export function abruptness(sound: Samples): number {
  const known = abrupt.get(sound)
  if (known !== undefined) return known
  const level = levels(sound, RATE / 100)
  const under = level.length ? percentile(level, 0.95) - level[0]! : 25 // dB
  const found = Math.min(1, Math.max(0, (25 - under) / 20))
  abrupt.set(sound, found)
  return found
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

/** The same recording, also when it was written down with less precision in between. */
export const sameSound = (one: Samples, other: Samples) => one.length === other.length && one.every((x, i) => Math.abs(x - other[i]!) < 1e-3)
