import { literal } from './pattern'

/** Words the speech model is known to misread, with a replacement that listeners approved. See docs/knowledge/pokka.md. */
export interface Replacement {
  word: string
  use: string
}

export const LEXICON: readonly Replacement[] = [
  { word: 'شکمو', use: 'پرخور' },
  { word: 'آهای', use: 'آی' },
]

/** Whole words only. «رود» is not in «می‌رود», nor «می»; but «گل» is in «گل‌ها». */
const whole = (word: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?<!(?<!\\p{L})ن?می\\u200c)${literal(word)}(?![\\p{L}\\p{M}${/^ن?می$/u.test(word) ? '\\u200c' : ''}])`, 'gu')

/** One word at one place: the nth time (from 0) that it is in a text. The same letters can be read in two ways in one sentence. */
export interface Spot extends Replacement {
  nth: number
}

/** Where a word starts in a text, each time. */
export const placesOf = (text: string, word: string) => [...text.matchAll(whole(word))].map(({ index }) => index)
export const timesIn = (text: string, word: string) => (word ? placesOf(text, word).length : 0)

/** The spots of a text that are in a part of it, counted from the start of that part. */
export const spotsIn = (text: string, spots: readonly Spot[], from: number, to = text.length): Spot[] =>
  spots.flatMap((spot) => {
    const at = placesOf(text, spot.word)[spot.nth]
    return at === undefined || at < from || at >= to ? [] : [{ ...spot, nth: spot.nth - timesIn(text.slice(0, from), spot.word) }]
  })

/** The spots after a text was edited: what is before and after the change keeps its sound. */
export function movedSpots(before: string, after: string, spots: readonly Spot[]): Spot[] {
  const shorter = Math.min(before.length, after.length)
  let head = 0
  while (head < shorter && before[head] === after[head]) head++
  let tail = 0
  while (tail < shorter - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++
  return spots.flatMap((spot) => {
    const at = placesOf(before, spot.word)[spot.nth]
    if (at === undefined) return []
    const now = at + spot.word.length <= head ? at : at >= before.length - tail ? at + after.length - before.length : -1
    const nth = placesOf(after, spot.word).indexOf(now)
    return nth < 0 ? [] : [{ ...spot, nth }]
  })
}

export const hasWord = (text: string, word: string) => Boolean(word) && whole(word).test(text)

export function misreadWords(text: string): Replacement[] {
  return LEXICON.filter(({ word }) => hasWord(text, word))
}

const HELD = 0xe000 // private characters that stand for a spot while the other words are respelled
/** The text with other spellings, by default those of the lexicon. A spot has its own, whatever the word is elsewhere. */
export function respell(text: string, words: readonly Replacement[] = LEXICON, spots: readonly Spot[] = []): string {
  const held = spots
    .flatMap(({ word, nth }, i) => {
      const at = placesOf(text, word)[nth]
      return at === undefined ? [] : [{ at, length: word.length, i }]
    })
    .sort((a, b) => b.at - a.at)
    .reduce((result, { at, length, i }) => result.slice(0, at) + String.fromCharCode(HELD + i) + result.slice(at + length), text)
  return words.reduce((result, { word, use }) => result.replace(whole(word), use), held).replace(/[\ue000-\uf8ff]/gu, (c) => spots[c.charCodeAt(0) - HELD]?.use ?? c)
}
