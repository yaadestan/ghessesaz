import { levels, RATE, type Samples } from './signal'

/** A part of a sound that takes longer or shorter, in seconds of the sound as it was made; 1 is as it is. */
export interface Pace {
  from: number
  to: number
  by: number
  /** Only the last vowel of it. */
  ending?: boolean
}

const BLOCK = RATE / 200
const HOP = RATE / 80
const REACH = RATE / 100 // samples by which a piece may move to fit its neighbour; more than one period of a deep voice
const LOW = 900 // Hz; vowels have their strength below, «ز» and «ش» above
const ENDING = 24 // blocks; a short vowel takes about 0.12 s
const RANGE = 14 // dB under the loudest vowel that still belong to vowels

/** How much of the change each block of a word takes: people draw out vowels, not consonants. */
function vowels(word: Samples): number[] {
  const low = new Float32Array(word.length)
  const share = 1 - Math.exp((-2 * Math.PI * LOW) / RATE)
  let once = 0
  let twice = 0
  for (let i = 0; i < word.length; i++) {
    once += share * (word[i]! - once)
    twice += share * (once - twice)
    low[i] = twice
  }
  const loudness = levels(low, BLOCK)
  const top = loudness.reduce((a, b) => Math.max(a, b), -Infinity)
  return loudness.map((db) => Math.max(0, 1 - (top - db) / RANGE))
}
/** The end of the last vowel: a «ـِ» follows other vowels without a gap («کوچولویِ»), so its length is what tells it apart. */
function lastVowel(weights: readonly number[]): number[] {
  const end = weights.findLastIndex((weight) => weight > 0.25) + 1
  return weights.map((weight, i) => (i < end && i >= end - ENDING ? weight : 0))
}

/** For every block of the sound, how many times its length it gets. */
function rates(sound: Samples, paces: readonly Pace[], speed: number): Float32Array {
  const result = new Float32Array(Math.ceil(sound.length / BLOCK)).fill(1 / speed)
  for (const { from, to, by, ending } of paces) {
    const first = Math.max(0, Math.round((from * RATE) / BLOCK))
    const word = vowels(sound.slice(first * BLOCK, Math.max(first * BLOCK, Math.round(to * RATE))))
    const weights = ending ? lastVowel(word) : word
    const size = ending ? Math.min(ENDING, weights.length) : weights.length
    const sum = weights.reduce((a, b) => a + b, 0)
    // Shortening may not take away more than there is.
    if (sum) weights.forEach((weight, i) => (result[first + i]! *= Math.max(0.35, 1 + ((by - 1) * size * weight) / sum)))
  }
  return result
}

const COARSE = 3 // samples between two places that are tried first
/** How much the sound after `at` is like the one after `natural`. Both must lie inside of it, which saves asking for every sample. */
function likeness(sound: Samples, natural: number, at: number, step: number): number {
  let alike = 0
  let power = 1e-9
  for (let i = 0; i < 2 * HOP; i += step) {
    const x = sound[at + i]!
    alike += x * sound[natural + i]!
    power += x * x
  }
  return alike / Math.sqrt(power)
}
/** The place near `target` where the sound goes on most like after `natural`: first roughly, then to the sample. */
function fitting(sound: Samples, natural: number, target: number, end: number): number {
  let best = target
  let most = -Infinity
  const search = (from: number, to: number, stride: number, step: number) => {
    most = -Infinity
    for (let at = Math.max(0, from); at <= Math.min(end, to); at += stride) {
      const score = likeness(sound, natural, at, step)
      if (score > most) [most, best] = [score, at]
    }
  }
  search(target - REACH, target + REACH, COARSE, 4)
  search(best - COARSE, best + COARSE, 1, 2)
  return best
}

export interface Stretched {
  sound: Samples
  /** The time of the first sound that is heard at a time of the new one, and the other way round. */
  sourceAt(time: number): number
  heardAt(time: number): number
}

/** Changes how long parts of a sound take, or all of it, without changing its pitch (WSOLA). At the usual pace it stays as it is, sample for sample. */
export function stretch(sound: Samples, paces: readonly Pace[], speed = 1): Stretched {
  const wanted = paces.filter(({ by, from, to }) => by !== 1 && to > from)
  if (!wanted.length && speed === 1) return { sound, sourceAt: (time) => time, heardAt: (time) => time }
  const lengths = rates(sound, wanted, speed)
  // Silence after the end, so that a piece can always be read.
  const padded = new Float32Array(sound.length + REACH + 4 * HOP)
  padded.set(sound)
  const pieces: number[] = []
  const places: number[] = []
  let place = 0 // in the sound as it was, for the next piece
  let last = -HOP
  while (place < sound.length) {
    const rate = lengths[Math.floor(place / BLOCK)] ?? 1
    const natural = last + HOP
    const target = Math.round(place)
    last = rate === 1 && Math.abs(natural - target) <= REACH ? natural : fitting(padded, Math.min(natural, sound.length + REACH + HOP), target, sound.length - 1)
    pieces.push(last)
    places.push(place / RATE)
    place += HOP / rate
  }
  const result = new Float32Array(pieces.length * HOP)
  // Each piece goes over into the next one along a raised cosine; the two always add up to one.
  for (const [k, start] of pieces.entries()) {
    const before = k ? pieces[k - 1]! + HOP : start
    for (let i = 0; i < HOP; i++) {
      const now = padded[start + i]!
      result[k * HOP + i] = before === start ? now : now + (padded[before + i]! - now) * (0.5 + 0.5 * Math.cos((Math.PI * i) / HOP))
    }
  }
  const step = HOP / RATE
  return {
    sound: result,
    sourceAt(time) {
      const k = Math.max(0, Math.min(places.length - 1, Math.floor(time / step)))
      const next = places[k + 1] ?? sound.length / RATE
      return places[k]! + (next - places[k]!) * Math.min(1, Math.max(0, time / step - k))
    },
    heardAt(time) {
      const next = places.findIndex((place) => place > time)
      const k = next < 0 ? places.length - 1 : Math.max(0, next - 1)
      const until = places[k + 1] ?? sound.length / RATE
      return (k + Math.min(1, Math.max(0, (time - places[k]!) / Math.max(1e-9, until - places[k]!)))) * step
    },
  }
}
export const paced = (sound: Samples, paces: readonly Pace[]): Samples => stretch(sound, paces).sound
