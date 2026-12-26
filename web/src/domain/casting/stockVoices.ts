import { noiseFloor } from '../audio/acoustics'
import type { Samples } from '../audio/signal'
import { NARRATOR } from '../story/story'
import { guessGender, named, type Gender } from './gender'

/** Synthetic voices that come with the program (public/voices), so that a story can be heard before anything is recorded. */
export const STOCK_VOICES = {
  narrator: 'راوی',
  grandmother: 'مادربزرگ',
  woman: 'زن گرم',
  girl: 'زن شاداب',
  man: 'مرد',
  elder: 'مرد با صدای بم',
  wolf: 'گرگ',
} as const

export type StockVoice = keyof typeof STOCK_VOICES
export const STOCK_VOICE_IDS = Object.keys(STOCK_VOICES) as StockVoice[]

const CLEAN = -44 // dB
/** Whether a clip is one of the first ready voices; those of today are cleaner than this. */
export const isNoisyReadyVoice = (clip: Samples) => noiseFloor(clip) > CLEAN

/** Voices for a kind of character, the best first. */
const BY_GENDER: Record<Gender, readonly StockVoice[]> = { man: ['man', 'elder', 'wolf'], woman: ['woman', 'girl', 'grandmother'] }
const ANY: readonly StockVoice[] = ['girl', 'woman', 'man', 'elder', 'grandmother', 'wolf']
const TYPES: { names: RegExp; gender?: Gender; voices: readonly StockVoice[] }[] = [
  { names: named('پیرزن|مادر\\s?بزرگ|مامان\\s?بزرگ|ننه|بی‌?بی'), gender: 'woman', voices: ['grandmother', ...BY_GENDER.woman] },
  { names: named('پیرمرد|پدر\\s?بزرگ|بابا\\s?بزرگ|پادشاه|شاه|سلطان'), gender: 'man', voices: ['elder', ...BY_GENDER.man] },
  { names: named('گرگ|خرس|دیو|غول|شیر|پلنگ|روباه'), voices: ['wolf', 'elder', 'man'] },
]

/** A ready voice for each character that suits who it is, and one that nobody else has as long as there are enough. */
export function stockCast(characters: readonly string[], genderOf: (name: string) => Gender | undefined = (name) => guessGender(name)): Map<string, StockVoice> {
  const wants = characters
    .filter((name) => name !== NARRATOR)
    .map((name) => {
      const gender = genderOf(name)
      // Who is surely a man or a woman is not what a word in the name may mean: «شیر خانم», or a wolf that the user wants as a woman.
      const type = TYPES.find((one) => one.names.test(name) && (!gender || !one.gender || one.gender === gender) && !(gender === 'woman' && !one.gender))
      return { name, voices: type?.voices ?? (gender ? BY_GENDER[gender] : ANY), rank: type ? 0 : gender ? 1 : 2 }
    })
    .toSorted((a, b) => a.rank - b.rank)
  const cast = new Map<string, StockVoice>()
  const users = (voice: StockVoice) => [...cast.values()].filter((other) => other === voice).length
  for (const { name, voices } of wants) cast.set(name, voices.toSorted((a, b) => users(a) - users(b))[0]!)
  if (characters.includes(NARRATOR)) cast.set(NARRATOR, genderOf(NARRATOR) === 'man' ? BY_GENDER.man.toSorted((a, b) => users(a) - users(b))[0]! : 'narrator')
  return cast
}
