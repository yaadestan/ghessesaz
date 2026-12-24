import { NARRATOR } from '../story/story'

/** Synthetic voices that come with the program (public/voices), so that a story can be heard before anything is recorded. */
export const STOCK_VOICES = {
  narrator: 'راوی',
  grandmother: 'مادربزرگ',
  worried: 'زن نگران',
  wolf: 'گرگ',
} as const

export type StockVoice = keyof typeof STOCK_VOICES
export const STOCK_VOICE_IDS = Object.keys(STOCK_VOICES) as StockVoice[]

const FITS: [StockVoice, RegExp][] = [
  ['wolf', /گرگ|خرس|دیو|غول|شیر|پلنگ|روباه|شاه|مرد|پدر|بابا|عمو|دایی|آقا/u],
  ['grandmother', /پیرزن|بزرگ|ننه|بی‌?بی|خاله|عمه|مادر|مامان|خانم/u],
]

/** A ready voice for each character: the one that suits its name, or one that nobody else has. */
export function stockCast(characters: readonly string[]): Map<string, StockVoice> {
  const cast = new Map<string, StockVoice>()
  const free = () => STOCK_VOICE_IDS.filter((voice) => ![...cast.values()].includes(voice) && voice !== 'narrator')
  for (const name of characters) {
    const fit = name === NARRATOR ? 'narrator' : FITS.find(([, names]) => names.test(name))?.[0]
    if (fit) cast.set(name, fit)
  }
  for (const name of characters) if (!cast.has(name)) cast.set(name, free().find((voice) => voice !== 'wolf') ?? free()[0] ?? 'worried')
  return cast
}
