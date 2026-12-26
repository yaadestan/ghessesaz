import { isVerb, opens, opensAfterVerb } from './words'

const LONG = 8 // words that are said in one breath
const NEAR = 3 // words that have to be on both sides of a rest

/** «سلاااام», «خیییلی»: how a writer draws a word out. Laughter («هههه») is not meant so. */
const DRAWN = /(?!ه)(\p{L})\1{2,}/gu
/** The word as it is usually written. A model and a recogniser know only that. */
export const undrawn = (text: string) => text.replace(/آا{2,}/gu, 'آ').replace(DRAWN, '$1')
/** How many letters the writer spent on drawing a word out; 0 when none. */
export const drawnLetters = (word: string) => Math.max(0, ...[...word.replace(/آ(?=ا{2})/gu, 'ا').matchAll(DRAWN)].map(([letters]) => letters.length))

/** The word before which a long clause takes a breath, if there is a good one: nearest to the middle, and never inside of a phrase. */
function breathIn(words: readonly string[]): number | undefined {
  if (words.length <= LONG) return undefined
  const good = words.flatMap((word, i) => {
    if (i < NEAR || i > words.length - NEAR) return []
    const joins = word === 'و' && words.slice(0, i).some(isVerb) && words.slice(i + 1).some(isVerb)
    return joins || opens(word) || (opensAfterVerb(word) && isVerb(words[i - 1]!)) ? [i] : []
  })
  const middle = words.length / 2
  return good.toSorted((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0]
}

/** Writers leave commas out. This puts one where a long sentence needs a breath. */
export function withBreaths(text: string): string {
  return text.replace(/[^،؛:.!؟?…\n«»()]+/gu, (clause) => {
    const words = clause.trim().split(/\s+/u)
    const at = breathIn(words)
    if (at === undefined) return clause
    const [lead, tail] = [/^\s*/u.exec(clause)![0], /\s*$/u.exec(clause)![0]]
    return `${lead}${words.slice(0, at).join(' ')}، ${words.slice(at).join(' ')}${tail}`
  })
}
