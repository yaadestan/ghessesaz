import { toneColour } from './acoustics'
import { levels, RATE, type Samples } from './signal'

const BLOCK = RATE / 200
const BACK = 0.35 // seconds before the end of a word in which its last vowel is
const BEYOND = 0.1 // seconds after it that are heard too, to know what vowel it was cut off in
const QUIETER = 9 // dB under the loudest of the vowels: a consonant
const SHORTEST = 6 // blocks
const LONGEST = 0.09 // seconds; a «ـِ» after another vowel starts somewhere inside of one long sound
/** dB by which «ِ» is brighter than «ا», «و» and «ُ»; about 20 in the voices of a story. */
const BRIGHTER = 10

/** How much stronger a vowel is around 2200 Hz than around 1150 Hz. */
function brightness(vowel: Samples): number {
  const padded = new Float32Array(Math.max(vowel.length, RATE / 5))
  padded.set(vowel, (padded.length - vowel.length) >> 1)
  const [dark, bright] = toneColour(padded, [1150, 2200])
  return bright! - dark!
}

/**
 * The «ـِ» at the end of a word that is said from `from` to `to`. A recogniser tells the end of a word up to 0.15 s too late, so the last
 * vowel can be the first one of the next word: the one before it is taken when it is much brighter («رباتِ بامزه»).
 */
export function endingOf(sound: Samples, from: number, to: number): readonly [from: number, to: number] {
  const start = Math.max(from, to - BACK)
  const part = sound.slice(Math.round(start * RATE), Math.round((to + BEYOND) * RATE))
  const low = new Float32Array(part.length)
  for (let i = 0, once = 0; i < part.length; i++) low[i] = once += 0.2 * (part[i]! - once) // up to about 900 Hz
  const loudness = levels(low, BLOCK)
  const top = loudness.reduce((a, b) => Math.max(a, b), -Infinity)
  const vowels: [from: number, to: number][] = []
  loudness.forEach((db, i) => {
    if (db < top - QUIETER) return
    const last = vowels.at(-1)
    if (last?.[1] === i) last[1]++
    else vowels.push([i, i + 1])
  })
  const ends = Math.round(((to - start) * RATE) / BLOCK)
  const [last, before] = vowels.filter(([a, b]) => b - a >= SHORTEST && a < ends - 1).toReversed()
  if (!last) return [Math.max(from, to - LONGEST), to]
  const bright = ([a, b]: readonly [number, number]) => brightness(part.slice(a * BLOCK, b * BLOCK))
  const [a, b] = before && bright(before) > bright(last) + BRIGHTER ? before : last
  const end = start + (Math.min(b, ends) * BLOCK) / RATE
  return [Math.max(start + (a * BLOCK) / RATE, end - LONGEST), end]
}
