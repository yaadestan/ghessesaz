import { RATE, type Samples } from './signal'

/** Loudness as ears take it, by ITU-R BS.1770: in LUFS, for a mono sound that comes from both speakers. */
const BLOCK = 0.4 // seconds
const STEP = 0.1
const SILENT = -70
const QUIET = -10 // under the mean of the rest, a block does not count
const BOTH_SPEAKERS = 10 * Math.log10(2)

type Biquad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number]
/** The two filters of BS.1770, for this rate. */
function weighting(): [Biquad, Biquad] {
  const shelf = Math.tan((Math.PI * 1681.974450955533) / RATE)
  const [q, high] = [0.7071752369554196, 10 ** (3.999843853973347 / 20)]
  const band = high ** 0.4996667741545416
  const a0 = 1 + shelf / q + shelf * shelf
  const pass = Math.tan((Math.PI * 38.13547087602444) / RATE)
  const p0 = 1 + pass / 0.5003270373238773 + pass * pass
  return [
    [(high + (band * shelf) / q + shelf * shelf) / a0, (2 * (shelf * shelf - high)) / a0, (high - (band * shelf) / q + shelf * shelf) / a0, (2 * (shelf * shelf - 1)) / a0, (1 - shelf / q + shelf * shelf) / a0],
    [1, -2, 1, (2 * (pass * pass - 1)) / p0, (1 - pass / 0.5003270373238773 + pass * pass) / p0],
  ]
}

const loudnessOf = (power: number) => -0.691 + BOTH_SPEAKERS + 10 * Math.log10(power + 1e-12)
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)

/** How loud the whole is; silences do not count. -Infinity when nothing is heard. */
export function lufs(sound: Samples): number {
  const [shelf, pass] = weighting()
  const step = Math.round(STEP * RATE)
  const steps: number[] = []
  let [x1, x2, y1, y2, z1, z2, sum] = [0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < sound.length; i++) {
    const x = sound[i]!
    const y = shelf[0] * x + shelf[1] * x1 + shelf[2] * x2 - shelf[3] * y1 - shelf[4] * y2
    const z = pass[0] * y + pass[1] * y1 + pass[2] * y2 - pass[3] * z1 - pass[4] * z2
    ;[x2, x1, y2, y1, z2, z1] = [x1, x, y1, y, z1, z]
    sum += z * z
    if ((i + 1) % step === 0) {
      steps.push(sum / step)
      sum = 0
    }
  }
  const size = Math.round(BLOCK / STEP)
  const blocks = steps.slice(size - 1).map((_, i) => mean(steps.slice(i, i + size)))
  const heard = blocks.filter((power) => loudnessOf(power) > SILENT)
  if (!heard.length) return -Infinity
  const least = loudnessOf(mean(heard)) + QUIET
  return loudnessOf(mean(heard.filter((power) => loudnessOf(power) > least)))
}

// Between two samples a wave can be higher than both; four points of it are looked at.
const TAPS = 6
const BETWEEN = [0.25, 0.5, 0.75].map((part) =>
  Array.from({ length: 2 * TAPS }, (_, i) => {
    const x = i - TAPS + 1 - part
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * Math.cos((Math.PI * x) / (2 * TAPS + 1)) ** 2
  }),
)
/** The highest point of the wave around a sample. */
function peakAt(sound: Samples, i: number): number {
  let top = Math.abs(sound[i]!)
  for (const weights of BETWEEN) {
    let sum = 0
    for (let j = 0; j < weights.length; j++) sum += (sound[i + j - TAPS + 1] ?? 0) * weights[j]!
    top = Math.max(top, Math.abs(sum))
  }
  return top
}

const SLICE = 24 // samples; 1 ms
const REACH = 8 // slices on each side in which the gain goes down before a peak and up after it

/** How much each sample must be turned down so that the peaks stay under a level, only around them; nothing when no peak is over it. */
export function holding(sound: Samples, decibels: number): ((i: number) => number) | undefined {
  const ceiling = 10 ** (decibels / 20)
  const count = Math.ceil(sound.length / SLICE)
  const wanted = new Float32Array(count).fill(1)
  let quiet = true
  for (let i = 0; i < sound.length; i++) {
    if (Math.abs(sound[i]!) < ceiling * 0.7) continue // even between samples it stays under
    const gain = ceiling / peakAt(sound, i)
    const slice = Math.floor(i / SLICE)
    if (gain < wanted[slice]!) {
      wanted[slice] = gain
      quiet = false
    }
  }
  if (quiet) return
  const around = (values: Float32Array, i: number, reach: number) => values.subarray(Math.max(0, i - reach), i + reach + 1)
  const least = wanted.map((_, i) => Math.min(...around(wanted, i, REACH)))
  const smooth = least.map((_, i) => {
    const near = around(least, i, REACH - 1)
    return near.reduce((a, b) => a + b, 0) / near.length
  })
  return (i) => {
    const place = i / SLICE - 0.5
    const slice = Math.max(0, Math.floor(place))
    const now = smooth[slice]!
    return now + ((smooth[slice + 1] ?? now) - now) * Math.max(0, Math.min(1, place - slice))
  }
}

/** Holds the peaks under a level, turning down only the moments around them. */
export function limitedTo(sound: Samples, decibels: number): Samples {
  const gain = holding(sound, decibels)
  return gain ? sound.map((x, i) => x * gain(i)) : sound
}

const HIGHEST = -1.5 // dB; MP3 adds a little
/** Brings the whole to a loudness, and its peaks under what a file may have. */
export function mastered(sound: Samples, target: number): Samples {
  const now = lufs(sound)
  if (now === -Infinity) return sound
  const gain = 10 ** ((target - now) / 20)
  return limitedTo(sound.map((x) => x * gain), HIGHEST)
}
