import { letters } from './persian'

const words = (text: string) => [...text.matchAll(/([^\s.!؟?…،؛:]+)([^\p{L}\p{N}]*)/gu)].map(([, word, after]) => ({ word: letters(word!), asks: /[؟?]/u.test(after!) }))

/**
 * How many questions of the text were not heard as questions. The recogniser sets «؟» by the melody as well as by the words: of four
 * takes of «کمکم می‌کنی؟», it heard two as plain sentences, as the listener did. A question whose last word was not heard is left out.
 */
export function unasked(text: string, heard: string): number {
  const left = words(heard)
  return words(text).filter(({ word, asks }) => {
    if (!asks) return false
    const same = left.filter((one) => one.word === word)
    const found = same.find((one) => one.asks) ?? same[0]
    if (found) left.splice(left.indexOf(found), 1)
    return found && !found.asks
  }).length
}
