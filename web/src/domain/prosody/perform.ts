import { endingOf } from '../audio/ending'
import { levels, percentile, RATE, seconds, type Samples } from '../audio/signal'
import type { Pace } from '../audio/tempo'
import { similarity } from '../text/persian'
import { wordPlaces, type HeardWord } from '../text/passage'
import type { Score } from './score'

/** What has to be done to a sound so that it follows a score. */
export interface Phrasing {
  /** Each silence that is there, and how long it should be. Nothing is cut out of the speech. */
  rests: readonly { from: number; to: number; seconds: number }[]
  paces: readonly Pace[]
  /** Ends of sentences that the voice ran through. */
  missed: number
}

const BLOCK = 0.01 // seconds
const SILENT = 32 // dB under the loud parts
/**
 * A silence is only made longer where the voice stops by itself. The recogniser tells a word up to half a second late, so where the voice
 * goes on, nobody knows the border well enough: of 216 silences that were let in at the quietest place near it, about 16 cut a word in two.
 */
const STOPS = 0.09 // seconds; the closure of «ت» or «چ» is mostly shorter
const LATE = { most: 0.6, least: -0.12 } // seconds by which the next word is told after the silence before it
const UNSURE = 0.5 // seconds more around a border, in which a silence is not taken for a mistake
const STAYS = 0.03 // seconds on each side of a silence that belong to the sounds beside it
const HESITATES = { least: 0.3, left: 0.15 } // seconds; a stop inside of a phrase that nobody asked for
const CLEARLY = 0.97 // likeness of what was heard to the text, from which it is sure that a stop is inside of a phrase
const TOO_LONG = 1.6 // times what is wanted
const EARLIER = 0.3 // seconds by which a word starts before it is told

type Span = readonly [from: number, to: number]

export function phrasingOf(score: Score, sound: Samples, heard: readonly HeardWord[]): Phrasing {
  const length = seconds(sound)
  const places = wordPlaces(score.words, heard, length)
  const loudness = levels(sound, RATE * BLOCK)
  if (!places || !loudness.length) return { rests: [], paces: [], missed: 0 }
  const silences = silencesOf(loudness, percentile(loudness, 0.95) - SILENT).filter(([from, to]) => from > 0 && to < length - BLOCK && to - from >= STOPS)
  const isAt = ([from, to]: Span, word: number, more = 0) => {
    const next = places[word + 1]![0]
    return to > next - LATE.most - more && to < next - LATE.least + more && from > places[word]![0] - EARLIER - more
  }
  const rests: { from: number; to: number; seconds: number }[] = []
  /** The silence after a word. */
  const after = new Map<number, Span>()
  const taken = new Set<Span>()
  let missed = 0
  // The strongest borders choose their silence first: a comma nearby must not take it.
  for (const { after: word, seconds: wanted, soft, full } of score.rests.toSorted((a, b) => b.seconds - a.seconds)) {
    const own = silences.filter((span) => !taken.has(span) && isAt(span, word)).toSorted((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]
    if (!own) {
      if (full) missed++
      continue
    }
    taken.add(own)
    after.set(word, own)
    const there = own[1] - own[0]
    if (there < wanted || (!soft && there > wanted * TOO_LONG)) rests.push({ from: own[0], to: own[1], seconds: wanted })
  }
  // What is left stands inside of a phrase.
  if (similarity(score.words.join(' '), heard.map(({ text }) => text).join(' ')) >= CLEARLY)
    for (const span of silences) {
      const [from, to] = span
      if (to - from >= HESITATES.least && !taken.has(span) && !score.rests.some(({ after }) => isAt(span, after, UNSURE)) && to < places.at(-1)![0]) rests.push({ from, to, seconds: HESITATES.left })
    }

  const paces = score.stretches.flatMap(({ word, by, ending }): Pace[] => {
    // Beside a silence the end of a word is known; elsewhere it goes on until the next one is told.
    const until = after.get(word)?.[0] ?? (word === places.length - 1 ? spokenEnd(silences, length, places[word]![0]) : undefined)
    if (ending && until === undefined) return []
    const to = until ?? places[word + 1]![0]
    const from = Math.max(after.get(word - 1)?.[1] ?? 0, Math.min(places[word]![0], to - 0.1) - (until === undefined ? 0 : EARLIER))
    if (to - from < 0.06) return []
    const [first, last] = ending ? endingOf(sound, from, to) : [from, to]
    return [{ from: first, to: last, by, ...(ending && { ending }) }]
  })
  return { rests: rests.toSorted((a, b) => a.from - b.from), paces: paces.toSorted((a, b) => a.from - b.from), missed }
}

/** Where the last word stops: at a silence after it, or with the sound. */
const spokenEnd = (silences: readonly Span[], length: number, start: number) => silences.find(([from]) => from > start)?.[0] ?? length

function silencesOf(loudness: ArrayLike<number>, under: number): Span[] {
  const found: Span[] = []
  for (let i = 0, from = 0; i <= loudness.length; i++) {
    if (i < loudness.length && loudness[i]! < under) continue
    if (i > from) found.push([from * BLOCK, i * BLOCK])
    from = i + 1
  }
  return found
}

/** The silences that are let in or shortened when the sound is said at `speed`, which stretches the silences that are there too. */
export const splicesFor = ({ rests }: Phrasing, speed = 1) =>
  rests.flatMap(({ from, to, seconds: wanted }) => {
    const there = (to - from) / speed
    const middle = (from + to) / 2
    if (there <= wanted) return wanted - there > 0.02 ? [{ from: middle, to: middle, silence: wanted - there }] : []
    // The middle goes; the way in and out of the silence stays as the voice left it.
    const more = Math.min(to - from - 2 * STAYS, (there - wanted) * speed)
    return more > 0.02 ? [{ from: middle - more / 2, to: middle + more / 2, silence: 0 }] : []
  })
