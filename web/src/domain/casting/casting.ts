import type { Mood } from '../story/mood'
import type { VoiceSample } from './voiceSample'

/** Moods that can stand in for each other, best first. Fear and softness work better from a calm clip than from a shouted one. */
const CLOSEST: Record<Mood, readonly Mood[]> = {
  neutral: ['soft', 'happy'],
  happy: ['excited', 'neutral'],
  excited: ['happy', 'neutral'],
  sad: ['soft', 'neutral'],
  afraid: ['neutral', 'soft', 'sad'],
  angry: ['excited', 'neutral'],
  soft: ['neutral', 'sad'],
}

/** The clip a character speaks a mood with: its own, else the closest one, else any. */
export function sampleFor(samples: readonly VoiceSample[], character: string, mood: Mood): VoiceSample | undefined {
  const own = samples.filter((sample) => sample.character === character)
  for (const wanted of [mood, ...CLOSEST[mood]]) {
    const found = own.find((sample) => sample.mood === wanted)
    if (found) return found
  }
  return own[0]
}

export const uncast = (samples: readonly VoiceSample[], characters: readonly string[]) =>
  characters.filter((name) => !samples.some((sample) => sample.character === name))

/** The clips worth making for a character: always a calm one, and one for each mood that cannot borrow it. */
export const clipsNeeded = (moods: readonly Mood[]): Mood[] => ['neutral', ...moods.filter((mood) => mood !== 'neutral' && CLOSEST[mood][0] !== 'neutral')]
