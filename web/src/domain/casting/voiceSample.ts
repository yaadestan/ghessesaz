import { hisses, noiseFloor } from '../audio/acoustics'
import { levels, RATE, seconds, trim, type Samples } from '../audio/signal'
import type { Mood } from '../story/mood'

export type SampleSource = 'recorded' | 'uploaded' | 'elevenlabs' | 'bundled'

/** A reference clip: the speech model copies its voice, tone, room, noise and even its mistakes. */
export interface VoiceSample {
  id: string
  character: string
  mood: Mood
  source: SampleSource
  audio: Samples
}

/** The speech model hears the first five seconds only. */
export const LONGEST = 5
const SHORTEST = 2.5
const NOISY = -28 // dB

export type SampleProblem = 'short' | 'noisy' | 'hiss'

/** Trims the silence and ends a long clip at its quietest moment after 3.5 s, not in the middle of a word. */
export function cutReference(recording: Samples): Samples {
  const clip = trim(recording)
  if (seconds(clip) <= LONGEST) return clip
  const block = RATE / 50
  const from = Math.round((3.5 * RATE) / block)
  const level = levels(clip.slice(0, LONGEST * RATE), block)
  let quietest = from
  for (let i = from; i < level.length; i++) if (level[i]! < level[quietest]!) quietest = i
  return clip.slice(0, Math.round((quietest + 0.5) * block))
}

export function problemsOf(clip: Samples): SampleProblem[] {
  const problems: SampleProblem[] = []
  if (seconds(clip) < SHORTEST) problems.push('short')
  if (hisses(clip)) problems.push('hiss')
  else if (noiseFloor(clip) > NOISY) problems.push('noisy')
  return problems
}
