/** Words the speech model is known to misread, with a replacement that listeners approved. See docs/knowledge/pokka.md. */
export interface Replacement {
  word: string
  use: string
}

export const LEXICON: readonly Replacement[] = [
  { word: 'شکمو', use: 'پرخور' },
  { word: 'آهای', use: 'آی' },
]

const whole = (word: string) => new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, 'gu')

export function misreadWords(text: string): Replacement[] {
  return LEXICON.filter(({ word }) => whole(word).test(text))
}

export function replaceMisread(text: string): string {
  return LEXICON.reduce((result, { word, use }) => result.replace(whole(word), use), text)
}
