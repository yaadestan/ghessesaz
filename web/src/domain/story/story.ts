import type { Spot } from '../text/lexicon'
import type { Mood } from './mood'

export const NARRATOR = 'راوی'

/** Beginning before the voice before it is over: that many seconds earlier, or at the same time as it. */
export type Overlap = number | 'together'

export interface Speech {
  kind: 'speech'
  id: string
  speaker: string
  mood: Mood
  text: string
  /** False when the speaker was guessed from the prose; the user is asked to look at it. */
  certain: boolean
  /** Words that are said in another way in this place only. */
  said?: Spot[]
  overlap?: Overlap
}

export interface Pause {
  kind: 'pause'
  id: string
  seconds: number
}

/** A sound of the scene (a door, birds). It is silent until the user gives it a file. */
export interface Cue {
  kind: 'cue'
  id: string
  label: string
  seconds: number
  /** What it sounds like, in English, for a sound generator. */
  prompt?: string
  overlap?: Overlap
}

/** A sound that goes on under what follows (a forest, rain), until the next one. Without a label, silence follows. */
export interface Ambience {
  kind: 'ambience'
  id: string
  label: string
  prompt?: string
}

export type Entry = Speech | Pause | Cue | Ambience

export const isSpeech = (entry: Entry): entry is Speech => entry.kind === 'speech'

/** The speakers in the order they first speak. */
export function charactersOf(entries: readonly Entry[]): string[] {
  return [...new Set(entries.filter(isSpeech).map((line) => line.speaker))]
}

export function moodsOf(entries: readonly Entry[], character: string): Mood[] {
  return [...new Set(entries.filter(isSpeech).filter((line) => line.speaker === character).map((line) => line.mood))]
}

export function renameCharacter(entries: readonly Entry[], from: string, to: string): Entry[] {
  return entries.map((entry) => (isSpeech(entry) && entry.speaker === from ? { ...entry, speaker: to, certain: true } : entry))
}
