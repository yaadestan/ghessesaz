import type { Asset } from '@/domain/library/asset'
import { FEELINGS, INSTRUMENTS, PARTS, type Feeling, type Instrument, type Part } from '@/domain/library/soundBrief'
import { FOLEY, type Foley } from '@/domain/synthesis/foley'
import { addressOf } from '@/domain/synthesis/recipe'
import { STOCK_VOICE_IDS, STOCK_VOICES, type StockVoice } from '@/domain/casting/stockVoices'

const VOICE_TAGS: Record<StockVoice, string[]> = { narrator: ['زن', 'خوش‌رو', 'قصه‌گو'], grandmother: ['زن', 'پیر', 'مهربان'], worried: ['زن', 'نگران'], woman: ['زن', 'گرم'], girl: ['زن', 'شاداب', 'جوان'], man: ['مرد', 'معمولی'], elder: ['مرد', 'بم', 'آرام'], wolf: ['مرد', 'بم', 'خشن'] }

const builtIn = (by: Pick<Asset, 'id' | 'name' | 'kind' | 'file'> & Partial<Asset>): Asset => ({ tags: [], seconds: 0, favourite: false, addedAt: 0, ...by })

/** The voices that come with the program, as part of the library. */
export const readyVoices = (): Asset[] =>
  STOCK_VOICE_IDS.map((voice) => builtIn({ id: `ready-${voice}`, kind: 'voice', name: STOCK_VOICES[voice], file: `voices/${voice}.mp3`, tags: VOICE_TAGS[voice], seconds: 5, mood: 'neutral' }))

export type StarterSound = Pick<Asset, 'kind' | 'name' | 'tags' | 'seconds' | 'credit'> & { file: string }
export const starterSounds = (list: readonly StarterSound[]): Asset[] => list.map((sound) => builtIn({ ...sound, id: `ready-${sound.file}`, file: `library/${sound.file}` }))

/** The instrument that fits a feeling, for who only chose the feeling. */
export const USUAL: Record<Feeling, Instrument> = { calm: 'box', playful: 'toys', adventure: 'orchestra', mystery: 'strings', sad: 'piano', magic: 'persian' }
const MADE = 'ساختهٔ برنامه'
const keysOf = <T extends string>(record: Record<T, unknown>) => Object.keys(record) as T[]

/** Sounds that the program makes itself when they are wanted: nothing to download, and free to use. */
export const madeSounds = (): Asset[] => [
  ...keysOf<Foley>(FOLEY).map((id) => {
    const [name, goesOn, seconds] = FOLEY[id]
    return builtIn({ id: `made-${id}`, kind: goesOn ? 'ambience' : 'effect', name, tags: [MADE], seconds, file: addressOf({ foley: id, seconds, seed: 1 }) })
  }),
  ...keysOf<Part>(PARTS).flatMap((part) =>
    keysOf<Feeling>(FEELINGS).map((feeling, seed) => {
      const instrument = USUAL[feeling]
      const seconds = PARTS[part][1]
      return builtIn({ id: `made-${part}-${feeling}`, kind: 'music', name: `${PARTS[part][0]}، ${FEELINGS[feeling][0]}`, tags: [MADE, INSTRUMENTS[instrument][0]], seconds, file: addressOf({ part, feeling, instrument, seconds, seed }) })
    }),
  ),
]
