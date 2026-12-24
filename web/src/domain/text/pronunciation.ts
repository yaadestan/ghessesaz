import type { Replacement } from './lexicon'

/**
 * Pokka guesses the short vowels that Persian does not write. These words it usually guesses wrong, and with this spelling
 * it says them right or clearly better in every voice that was measured; see docs/knowledge/pokka.md.
 */
export const POKKA_SPELLINGS: readonly Replacement[] = [
  { word: 'کدوی', use: '/kæduje/' },
  { word: 'به‌به', use: 'بَه بَه' },
  { word: 'بزی', use: 'بُزی' },
  { word: 'جوید', use: '/dʒævid/' },
  { word: 'حبه‌ی', use: '/hæbbeje/' },
]
