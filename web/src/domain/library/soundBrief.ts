import type { Kind } from './asset'
import { inEnglish } from './soundWords'

/** What a sound generator can be asked for; people speak in voices. */
export type Makeable = Exclude<Kind, 'voice'>

/** The choices for a piece of music, by the names the user sees, with what a composer model is told. */
export const FEELINGS = {
  calm: ['آرام و خواب‌آور', 'calm, tender, sleepy'],
  playful: ['شاد و بازیگوش', 'playful, bouncy, cheerful'],
  adventure: ['ماجراجویانه', 'adventurous, brave, moving forward'],
  mystery: ['رازآلود', 'mysterious, curious, light suspense, never frightening'],
  sad: ['غمگین و لطیف', 'gently sad, warm, hopeful at the end'],
  magic: ['جادویی', 'magical, sparkling, full of wonder'],
} as const
export type Feeling = keyof typeof FEELINGS
export const INSTRUMENTS = {
  box: ['جعبه موسیقی', 'music box, celesta'],
  persian: ['سنتور و نی', 'Persian santur, ney flute, soft daf'],
  strings: ['سه‌تار و کمانچه', 'Persian setar, kamancheh'],
  piano: ['پیانو', 'soft felt piano'],
  toys: ['سازهای بچگانه', 'glockenspiel, ukulele, pizzicato strings, toy piano'],
  orchestra: ['ارکستر کوچک', 'small orchestra, woodwinds, light strings'],
} as const
export type Instrument = keyof typeof INSTRUMENTS
/** Where the music goes; it decides its shape. */
export const PARTS = {
  intro: ['شروع برنامه', 12, 'Opening theme of an audio story for children: a short, memorable melody that starts at once and ends with a clear, resolved cadence'],
  music: ['زیر صدای قصه', 60, 'Background music under a storyteller: sparse and even, no strong melody, no sudden accents, nothing that covers a voice, loops smoothly'],
  outro: ['پایان برنامه', 15, 'Closing theme of an audio story for children: warm and satisfied, slows down and ends softly on a final chord'],
} as const
export type Part = keyof typeof PARTS

export const musicPrompt = (part: Part, feeling: Feeling, instrument: Instrument) => `${PARTS[part][2]}. Mood: ${FEELINGS[feeling][1]}. Instruments: ${INSTRUMENTS[instrument][1]}. Instrumental, no vocals.`

/** A description for a sound of the scene, from Persian or English words; empty when they are not known. */
export function soundPrompt(words: string, kind: Exclude<Makeable, 'music'>): string {
  const english = inEnglish(words)
  if (!english) return ''
  return kind === 'ambience' ? `Continuous background of ${english}, steady and natural, no voices, no music` : `${english}, single clear sound, close, clean recording, no music, no voices`
}
