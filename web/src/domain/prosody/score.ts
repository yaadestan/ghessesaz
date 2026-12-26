import type { Mood } from '../story/mood'
import { drawnLetters, withBreaths } from './spelling'
import { announces, isCall, isMeasure, isNumber, isTurn, REST_OF } from './words'

/** How a text should be said: where it rests and which words are drawn out. It knows nothing of a sound; see `perform.ts`. */
export interface Score {
  words: readonly string[]
  rests: readonly Rest[]
  stretches: readonly Stretch[]
}
export interface Rest {
  /** The word before it, from 0. */
  after: number
  seconds: number
  /** The writer did not ask for it: it is only made where the voice already gives way. */
  soft?: boolean
  /** The end of a sentence, where the voice has to come to rest. A short call, «وای!», may run into what follows. */
  full?: boolean
}
export interface Stretch {
  word: number
  by: number
  /** Only its last vowel. */
  ending?: boolean
}
export interface Manner {
  mood?: Mood
  /** Whoever tells the story leaves more time than the characters take. */
  teller?: boolean
  /** 1 is natural; less rests less. */
  rests?: number
}

/** Seconds. A teller of children's stories rests 0.3 to 1.05 s between phrases (Yang 2007). */
const SECONDS = { comma: 0.28, breath: 0.2, count: 0.35, again: 0.12, colon: 0.35, sentence: 0.5, call: 0.35, trailing: 0.6, question: 0.65, turn: 0.7 }
const OTHERS = 0.8 // of the rests of the teller
const MOST = 2.2 // times; more sounds like a broken tape
const LETTER = 0.3 // of its length that a word gets for each letter too many

const WORD = /[\p{L}\p{M}\p{N}‌/]+/gu

export function scoreOf(text: string, { mood = 'neutral', teller = false, rests: scale = 1 }: Manner = {}): Score {
  const spaced = withBreaths(text)
  const found = [...spaced.matchAll(WORD)]
  const words = found.map(([word]) => word)
  const marks = found.map(({ index, 0: word }, i) => spaced.slice(index + word.length, found[i + 1]?.index ?? spaced.length))
  // The commas that were added are those that the text itself does not have.
  const written = [...text.matchAll(WORD)].map(({ index, 0: word }, i, all) => text.slice(index + word.length, all[i + 1]?.index ?? text.length))
  const factor = REST_OF[mood] * (teller ? 1 : OTHERS) * scale
  const rests: Rest[] = []
  const stretches: Stretch[] = []
  let sentence = 0 // words so far
  words.forEach((word, i) => {
    sentence++
    const mark = marks[i]!
    const next = words[i + 1]
    const letters = drawnLetters(word)
    const lively = mood === 'happy' || mood === 'excited'
    const by = letters
      ? Math.min(MOST, 1 + LETTER * (letters - 1))
      : isCall(word) && /[!…،]/u.test(mark) ? 1.25
      : next === word && !/[.!؟?…]/u.test(mark) && !isNumber(word) ? 1.2
      : lively && isMeasure(word) ? 1.2
      : 1
    if (by > 1) stretches.push({ word: i, by })
    else if (mark.includes('…')) stretches.push({ word: i, by: 1.3, ending: true })
    else if ((mood === 'soft' || mood === 'sad') && /[.!؟?]/u.test(mark)) stretches.push({ word: i, by: 1.15, ending: true })
    if (next === undefined) return
    const ends = /[.!؟?…]/u.test(mark)
    const seconds = ends || /[،؛:,;–—]/u.test(mark) ? restAt(mark, word, next, sentence) : 0
    const full = ends && !isShortCall(mark, sentence)
    if (ends) sentence = 0
    if (!seconds) return
    const soft = !/[^\s«»"()]/u.test(written[i] ?? '')
    rests.push({ after: i, seconds: seconds * factor, ...(soft && { soft }), ...(full && { full }) })
  })
  return { words, rests, stretches }

  function restAt(mark: string, word: string, next: string, length: number): number {
    if (isTurn(next)) return SECONDS.turn
    if (mark.includes('…')) return SECONDS.trailing
    if (/[؟?]/u.test(mark)) return teller ? SECONDS.question : SECONDS.sentence
    if (isShortCall(mark, length)) return SECONDS.call
    if (/[.!]/u.test(mark)) return SECONDS.sentence
    if (/[:؛;–—]/u.test(mark)) return SECONDS.colon
    if (word === next) return SECONDS.again
    if (isNumber(word) && isNumber(next)) return SECONDS.count
    return SECONDS.comma
  }
}

const isShortCall = (mark: string, length: number) => mark.includes('!') && !/[؟?…]/u.test(mark) && length <= 2

/** Seconds between two lines: what was said last and what comes now decide how long. */
export function restBetween(before: string, now: string, same: boolean): number {
  const text = before.trimEnd()
  const start = /[\p{L}\p{M}‌]+/u.exec(now)?.[0] ?? ''
  const usual = announces(text) || text.endsWith(':') ? 0.3 : /[؟?][!»"]*$/u.test(text) ? (same ? 0.7 : 0.35) : same ? 0.4 : 0.45
  return usual + (text.endsWith('…') ? 0.25 : 0) + (isTurn(start) ? 0.3 : 0)
}
