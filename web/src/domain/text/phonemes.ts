/** The sounds of Persian, and how Pokka and the user write them. ElevenLabs reads the same IPA between slashes: «/kæduje/». */
export interface Phoneme {
  ipa: string
  /** Persian letters or the mark that usually write it. */
  letters: string
  /** A familiar word in which it is clearly heard, and the sounds of that word. */
  word: string
  sound: string
}

export const VOWELS: readonly Phoneme[] = [
  { ipa: 'æ', letters: 'ـَ', word: 'ابر', sound: 'æbr' },
  { ipa: 'e', letters: 'ـِ', word: 'دل', sound: 'del' },
  { ipa: 'o', letters: 'ـُ', word: 'گل', sound: 'ɡol' },
  { ipa: 'ɒ', letters: 'آ ا', word: 'آب', sound: 'ɒb' },
  { ipa: 'i', letters: 'ای ی', word: 'سیب', sound: 'sib' },
  { ipa: 'u', letters: 'او و', word: 'توپ', sound: 'tup' },
]
export const CONSONANTS: readonly Phoneme[] = [
  { ipa: 'p', letters: 'پ', word: 'پدر', sound: 'pedær' },
  { ipa: 'b', letters: 'ب', word: 'باد', sound: 'bɒd' },
  { ipa: 't', letters: 'ت ط', word: 'توت', sound: 'tut' },
  { ipa: 'd', letters: 'د', word: 'دوست', sound: 'dust' },
  { ipa: 'k', letters: 'ک', word: 'کتاب', sound: 'ketɒb' },
  { ipa: 'ɡ', letters: 'گ', word: 'گاو', sound: 'ɡɒv' },
  { ipa: 'ɢ', letters: 'ق غ', word: 'قند', sound: 'ɢænd' },
  { ipa: 'ʔ', letters: 'ع ء', word: 'ساعت', sound: 'sɒʔæt' },
  { ipa: 'f', letters: 'ف', word: 'فیل', sound: 'fil' },
  { ipa: 'v', letters: 'و', word: 'ورزش', sound: 'værzeʃ' },
  { ipa: 's', letters: 'س ص ث', word: 'سبز', sound: 'sæbz' },
  { ipa: 'z', letters: 'ز ذ ض ظ', word: 'زرد', sound: 'zærd' },
  { ipa: 'ʃ', letters: 'ش', word: 'شب', sound: 'ʃæb' },
  { ipa: 'ʒ', letters: 'ژ', word: 'ژله', sound: 'ʒele' },
  { ipa: 'x', letters: 'خ', word: 'خانه', sound: 'xɒne' },
  { ipa: 'h', letters: 'ه ح', word: 'هوا', sound: 'hævɒ' },
  { ipa: 'tʃ', letters: 'چ', word: 'چای', sound: 'tʃɒj' },
  { ipa: 'dʒ', letters: 'ج', word: 'جوجه', sound: 'dʒudʒe' },
  { ipa: 'm', letters: 'م', word: 'مادر', sound: 'mɒdær' },
  { ipa: 'n', letters: 'ن', word: 'نان', sound: 'nɒn' },
  { ipa: 'l', letters: 'ل', word: 'لیمو', sound: 'limu' },
  { ipa: 'r', letters: 'ر', word: 'راه', sound: 'rɒh' },
  { ipa: 'j', letters: 'ی', word: 'یخ', sound: 'jæx' },
]
export const PHONEMES = [...VOWELS, ...CONSONANTS]

/** Other ways to write the same sounds: with a length mark, or as other sources and keyboards write them. */
const VARIANTS: Record<string, string> = { ː: '', ˈ: '', '.': '', '͡': '', a: 'æ', ɑ: 'ɒ', â: 'ɒ', ɛ: 'e', ɔ: 'o', ʧ: 'tʃ', ʤ: 'dʒ', g: 'ɡ', q: 'ɢ', ɣ: 'ɢ', ʁ: 'ɢ', ɾ: 'r', ɹ: 'r', χ: 'x' }
const SYMBOL = new RegExp(PHONEMES.map(({ ipa }) => ipa).toSorted((a, b) => b.length - a.length).join('|'), 'gu')

/** The sounds of a word written in IPA, or nothing when some of it is not a sound of Persian. */
export function readIpa(ipa: string): string[] | undefined {
  const tidy = [...ipa.normalize('NFC')].map((c) => VARIANTS[c] ?? c).join('')
  const sounds = tidy.match(SYMBOL) ?? []
  return sounds.length && sounds.join('') === tidy ? sounds : undefined
}

const BETWEEN_SLASHES = /\/([^/\s]+)\//gu
export const isIpa = (spelling: string) => /^\/[^/\s]+\/$/u.test(spelling)
export const inSlashes = (sounds: readonly string[]) => `/${sounds.join('')}/`

/**
 * Pokka has phoneme tokens for English and French only. Measured on Persian words, this mix of them comes closest:
 * the French «e» and «o», the rest from English, and the Persian letters for the two sounds that neither has.
 */
const POKKA: Record<string, string> = {
  æ: '<en:æ>', e: '<fr:e>', o: '<fr:o>', ɒ: '<en:ɑ><en:ː>', i: '<en:i><en:ː>', u: '<en:u><en:ː>',
  tʃ: '<en:ʧ>', dʒ: '<en:ʤ>', r: '<en:ɹ>', x: 'خ', ɢ: 'ق',
}

/** The text for Pokka: words in IPA become its phoneme tokens. */
export const pokkaText = (text: string) =>
  text.replace(BETWEEN_SLASHES, (whole, ipa: string) => readIpa(ipa)?.map((sound) => POKKA[sound] ?? `<en:${sound}>`).join('') ?? whole)

const MARKS: Record<string, string> = { '\u064e': 'æ', '\u0650': 'e', '\u064f': 'o' }
const SHADDA = '\u0651'
const LETTERS = new Map(CONSONANTS.flatMap(({ ipa, letters }) => letters.split(' ').map((letter) => [letter, ipa] as const)))

/**
 * A first guess at the sounds of a written word, for the user to complete: Persian does not write short vowels,
 * so they appear only where the word has marks.
 */
export function guessSounds(word: string): string[] {
  const letters = word.match(/[^\p{M}\u200c]\p{M}*/gu) ?? []
  const isVowel = (sound = '') => VOWELS.some(({ ipa }) => ipa === sound)
  const sounds: string[] = []
  letters.forEach((written, i) => {
    const letter = written[0]!
    const mark = [...written.slice(1)].map((c) => MARKS[c]).find(Boolean)
    const next = letters[i + 1]?.[0] ?? ''
    if (letter === 'آ') sounds.push('ɒ')
    else if (letter === 'ا') {
      if (mark) sounds.push(mark)
      else if (i || !'یو'.includes(next || ' ')) sounds.push(i ? 'ɒ' : 'æ')
    } else if (letter === 'و' || letter === 'ی') {
      const consonant = mark || (i === 0 && next !== '') || isVowel(sounds.at(-1)) || next === 'ا'
      const afterSilentAlef = i === 1 && letters[0] === 'ا'
      sounds.push(consonant && !afterSilentAlef ? (letter === 'و' ? 'v' : 'j') : letter === 'و' ? 'u' : 'i')
      if (mark) sounds.push(mark)
    } else if (letter === 'ه' && i > 0 && i === letters.length - 1 && !mark && !isVowel(sounds.at(-1))) sounds.push('e')
    else {
      const sound = LETTERS.get(letter)
      if (sound) sounds.push(sound, ...(written.includes(SHADDA) ? [sound] : []), ...(mark ? [mark] : []))
    }
  })
  return sounds
}
