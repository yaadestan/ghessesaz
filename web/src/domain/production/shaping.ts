import { concat, quietest, RATE, seconds, silence, type Samples } from '../audio/signal'
import { stretch, type Pace } from '../audio/tempo'
import { plainText } from '../story/delivery'

/** A part of a sound that is taken out, with a silence in its place; an empty part only lets the silence in. In seconds of the sound as it was made. */
export interface Splice {
  from: number
  to: number
  silence: number
}
/** What the user changed inside a sound. */
export interface Shaping {
  paces?: readonly Pace[]
  /** 1 is as it was made, 2 twice as fast. */
  speed?: number
  splices?: readonly Splice[]
}
export const SPEEDS = { least: 0.7, most: 1.5 }
/** How fast somebody reads, in words. */
export const READING_SPEEDS = [[0.75, 'خیلی شمرده'], [0.83, 'شمرده'], [0.92, 'کمی آرام‌تر'], [1, 'همان‌طور که ساخته شد'], [1.1, 'کمی تندتر'], [1.2, 'تند']] as const
/** Words a minute that are easy to follow; whoever tells the story leaves more time than the characters take. */
const EASY = { teller: 140, others: 165 }
const SLOWEST = 0.78 // slower than this a voice sounds drawn out
const FEWEST = 5 // words; a call or a short answer may be fast
/** How much a line has to be slowed down so that it can be followed; 1 when it is calm enough. The speech model reads some lines half as fast again as others. */
export function easySpeed(text: string, sound: Samples, teller: boolean): number {
  const words = plainText(text).split(/\s+/u).filter(Boolean).length
  if (words < FEWEST) return 1
  const pace = (words * 60) / seconds(sound)
  return Math.max(SLOWEST, Math.min(1, (teller ? EASY.teller : EASY.others) / pace))
}
const REACH = 0.06 // seconds in which a quieter place for a cut is looked for
const SOFT = 0.006 // seconds; a cut should not click

export interface Shaped {
  sound: Samples
  /** The time in the sound as it was made that is heard at a time of the shaped one. */
  sourceAt(time: number): number
  /** The other way round; what was taken out is heard, so to say, at the splice. */
  heardAt(time: number): number
}

function softened(part: Samples, start: boolean, end: boolean): Samples {
  const size = Math.min(part.length / 2, SOFT * RATE)
  return part.map((x, i) => x * Math.min(1, start ? i / size : 1, end ? (part.length - 1 - i) / size : 1))
}

/** Changes the pace, takes parts out and lets silences in. The sound itself is never changed, so every change can be taken back. */
export function shape(sound: Samples, { paces = [], speed = 1, splices = [] }: Shaping): Shaped {
  const { sound: stretched, sourceAt, heardAt } = stretch(sound, paces, speed)
  if (!splices.length) return { sound: stretched, sourceAt, heardAt }
  const parts: Samples[] = []
  /** Where each kept part starts in the result, and in the stretched sound. */
  const starts: (readonly [here: number, there: number])[] = []
  let done = 0
  let length = 0
  const keep = (to: number, last: boolean) => {
    const part = stretched.slice(Math.round(done * RATE), Math.round(to * RATE))
    starts.push([length, done])
    parts.push(softened(part, done > 0, !last))
    length += seconds(part)
  }
  for (const splice of splices.toSorted((a, b) => a.from - b.from)) {
    const [from, to] = [Math.max(done, heardAt(splice.from)), Math.max(done, heardAt(splice.to))]
    keep(from, false)
    parts.push(silence(splice.silence))
    length += splice.silence
    done = to
  }
  keep(seconds(stretched), true)
  const result = concat(parts)
  const shaped: Shaped = {
    sound: result,
    heardAt(time) {
      let [low, high] = [0, seconds(result)]
      for (let i = 0; i < 24; i++) {
        const middle = (low + high) / 2
        if (shaped.sourceAt(middle) < time) low = middle
        else high = middle
      }
      return high
    },
    sourceAt(time) {
      const at = starts.findLastIndex(([here]) => here <= time)
      const [here, there] = starts[Math.max(0, at)]!
      const until = seconds(parts[Math.max(0, at) * 2]!) // a silence stands between two parts
      return sourceAt(there + Math.min(until, Math.max(0, time - here)))
    },
  }
  return shaped
}

/** The nearest quiet place, so that a cut goes between two sounds and not through one. */
export const quietPlace = (sound: Samples, at: number) => Math.max(0, Math.min(seconds(sound), quietest(sound, at, REACH)))
