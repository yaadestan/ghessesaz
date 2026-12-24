/** Words the speech model is known to misread, with a replacement that listeners approved. See docs/knowledge/pokka.md. */
export interface Replacement {
  word: string
  use: string
}

export const LEXICON: readonly Replacement[] = [
  { word: 'شکمو', use: 'پرخور' },
  { word: 'آهای', use: 'آی' },
]

const literal = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const whole = (word: string) => new RegExp(`(?<![\\p{L}\\p{M}])${literal(word)}(?![\\p{L}\\p{M}])`, 'gu')

export function misreadWords(text: string): Replacement[] {
  return LEXICON.filter(({ word }) => whole(word).test(text))
}

/** The text with other spellings, by default those of the lexicon. */
export function respell(text: string, words: readonly Replacement[] = LEXICON): string {
  return words.reduce((result, { word, use }) => result.replace(whole(word), use), text)
}
