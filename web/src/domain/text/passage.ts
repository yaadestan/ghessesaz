import { placesOf } from './lexicon'
import { letters } from './persian'

/** Words where they stand, because a word alone sounds different from the same word in its sentence. */
export interface Passage {
  before: string
  words: string
  after: string
}
/** The nth time (from 0) that a word is in a sentence. */
export function passageAt(sentence: string, words: string, nth = 0): Passage | undefined {
  const at = placesOf(sentence, words)[nth]
  return at === undefined ? undefined : { before: sentence.slice(0, at), words, after: sentence.slice(at + words.length) }
}

/** A word as a recogniser heard it, in seconds. */
export interface HeardWord {
  text: string
  start: number
  end: number
}

/** For every letter of `a` the letter of `b` that stands for it, along the cheapest way from one text to the other. */
function matching(a: string, b: string): number[] {
  const width = b.length + 1
  const cost = new Uint16Array((a.length + 1) * width)
  for (let i = 0; i <= a.length; i++)
    for (let j = 0; j < width; j++)
      cost[i * width + j] = !i || !j ? i + j : Math.min(cost[(i - 1) * width + j]! + 1, cost[i * width + j - 1]! + 1, cost[(i - 1) * width + j - 1]! + Number(a[i - 1] !== b[j - 1]))
  const partner = new Array<number>(a.length).fill(0)
  for (let i = a.length, j = b.length; i > 0; ) {
    const here = cost[i * width + j]!
    if (j && here === cost[(i - 1) * width + j - 1]! + Number(a[i - 1] !== b[j - 1])) partner[--i] = --j
    else if (j && here === cost[i * width + j - 1]! + 1) j--
    else partner[--i] = Math.max(0, j - 1)
  }
  return partner
}

/** Where each word of a sentence is heard, without the silence after it. */
export function wordPlaces(words: readonly string[], heard: readonly HeardWord[], length: number): [from: number, to: number][] | undefined {
  const owners = heard.flatMap((word, i) => [...letters(word.text)].map(() => i))
  if (!owners.length) return undefined
  const spelt = words.map(letters)
  const partner = matching(spelt.join(''), heard.map(({ text }) => letters(text)).join(''))
  let first = 0
  return spelt.map((word) => {
    const last = first + Math.max(0, word.length - 1)
    const [from, to] = [first, last].map((at) => heard[owners[partner[Math.min(at, partner.length - 1)]!]!]!) as [HeardWord, HeardWord]
    first += word.length
    return [Math.min(from.start, length), Math.min(to.end, length)]
  })
}

/** Where some words of a sentence are heard: from and to in seconds. The recogniser may have written the sentence a little differently. */
export function passageOf(before: string, words: string, after: string, heard: readonly HeardWord[], length: number): [from: number, to: number] | undefined {
  const owners = heard.flatMap((word, i) => [...letters(word.text)].map(() => i))
  const first = letters(before).length
  const last = first + letters(words).length - 1
  if (!owners.length || last < first) return undefined
  const partner = matching(letters(`${before} ${words} ${after}`), heard.map(({ text }) => letters(text)).join(''))
  const [from, to] = [owners[partner[first]!]!, owners[partner[last]!]!]
  // A word goes on until the next one starts; its own end is told too early before a comma.
  return [heard[from]!.start, Math.min(heard[to + 1]?.start ?? length, heard[to]!.end + 0.6)]
}
