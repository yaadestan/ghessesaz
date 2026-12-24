import { hisses, measureVoice, noiseFloor, toneColour } from '../audio/acoustics'
import { levels, RATE, seconds, trim, type Samples } from '../audio/signal'
import { SAME_CLIP } from './likeness'
import type { Mood } from '../story/mood'

export type SampleSource = 'recorded' | 'uploaded' | 'elevenlabs' | 'bundled' | 'library'

/** A reference clip: the speech model copies its voice, tone, room, noise and even its mistakes. */
export interface VoiceSample {
  id: string
  character: string
  mood: Mood
  source: SampleSource
  audio: Samples
  /** How much it is like the calm clip of the same character, when the program could tell. */
  likeness?: number
}

/** The speech model hears the first five seconds only. */
export const LONGEST = 5
const SHORTEST = 2.5
const NOISY = -28 // dB

export type SampleProblem = 'short' | 'noisy' | 'hiss'

/** A mood may lift a voice a lot, but further from its calm clip than this it is probably heard as somebody else. */
const LIKE = { pitch: 7, tone: 7 } // semitones, dB
const portraits = new WeakMap<Samples, { pitch?: number; tone: number[] }>()
function portraitOf(clip: Samples) {
  if (!portraits.has(clip)) portraits.set(clip, { pitch: measureVoice(clip).pitch, tone: toneColour(clip) })
  return portraits.get(clip)!
}
/** The usual pitch of a clip, in semitones. */
export const pitchOf = (clip: Samples) => portraitOf(clip).pitch
/** Whether the clip of a mood may sound like another person than the calm clip of the same character. */
export function isStranger({ audio: clip, likeness }: Pick<VoiceSample, 'audio' | 'likeness'>, calm: Samples): boolean {
  if (likeness !== undefined) return likeness < SAME_CLIP
  const { pitch, tone } = differenceOf(clip, calm)
  return tone > LIKE.tone || (pitch !== undefined && Math.abs(pitch) > LIKE.pitch)
}
/** How far a sound is from the calm clip: semitones higher, and dB of tone colour. */
export function differenceOf(clip: Samples, calm: Samples): { pitch?: number; tone: number } {
  const [one, other] = [portraitOf(clip), portraitOf(calm)]
  const tone = one.tone.reduce((sum, x, i) => sum + Math.abs(x - other.tone[i]!), 0) / one.tone.length
  return { tone, ...(one.pitch !== undefined && other.pitch !== undefined && { pitch: one.pitch - other.pitch }) }
}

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
