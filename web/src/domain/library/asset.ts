import type { Mood } from '../story/mood'
import type { Role } from './actor'
import { conceptsIn, isMusic } from './soundWords'

/** What a sound is for. */
export const KINDS = { voice: 'صدای آدم', effect: 'افکت', ambience: 'زمینه', music: 'موسیقی' } as const
export type Kind = keyof typeof KINDS
export const KIND_IDS = Object.keys(KINDS) as Kind[]

/** Who made a sound and under which conditions it may be used. */
export interface Credit {
  title: string
  creator?: string
  licence?: string
  /** Where it was found. */
  page?: string
}

/** A sound of the library, without the sound itself. */
export interface Asset {
  id: string
  kind: Kind
  name: string
  tags: string[]
  seconds: number
  favourite: boolean
  addedAt: number
  /** The last time it was put into a story. */
  usedAt?: number
  /** The feeling of a voice. */
  mood?: Mood
  /** The character that a voice belongs to, when it was kept with all its moods. */
  actor?: Role
  /** What a model made it from. */
  prompt?: string
  /** Missing for the user's own sounds. */
  credit?: Credit
  /** The file in the folder of voices that it was read from, as it was then. */
  origin?: string
  /** It comes with the program; this is its file. */
  file?: string
}

const LONG = 12 // seconds
/** What a sound with this name is probably for. The user can say otherwise. */
export const guessKind = (name: string, seconds: number): Kind => (isMusic(name) ? 'music' : seconds >= LONG ? 'ambience' : 'effect')

/** Tags for a sound from the words that came with it: in Persian, each thing once. */
export const guessTags = (...words: readonly string[]) => conceptsIn(words.join(' ')).map(({ fa }) => fa[0]!)

export const tidyTags = (tags: readonly string[]) => [...new Set(tags.map((tag) => tag.replace(/#|\s+/gu, ' ').trim()).filter(Boolean))]

/** May be used without naming anyone. */
export const isFree = ({ licence = '' }: Credit) => /^(?:cc0|public domain|pd\b)/iu.test(licence)

export const creditLine = ({ title, creator, licence, page }: Credit) => [`«${title}»`, creator && `از ${creator}`, licence, page].filter(Boolean).join('، ')
