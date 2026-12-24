import { sampleFor } from '@/domain/casting/casting'
import { pitchOf, type VoiceSample } from '@/domain/casting/voiceSample'
import { reasonFor, type Priced } from '@/domain/production/improve'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { trim, type Samples } from '@/domain/audio/signal'
import type { Dictionary } from './dictionary'
import { actingScript, type Performer } from './performers'
import type { Assess, Recognizer, VoiceStudio } from './ports'
import { chosenTakes, validTakes, voiceOf, type Project } from './project'

/** A segment that Pokka speaks and a paid studio could act instead. */
export interface Improvable extends Priced {
  segment: Segment
}

/** Every segment that has a clip, with its price, and with a reason when it is worth paying for. */
export function improvable(project: Project, segments: readonly Segment[], dictionary: Dictionary): Improvable[] {
  if (project.performer !== 'pokka') return []
  const chosen = chosenTakes(project)
  return segments.flatMap((segment) => {
    const clip = project.samples.find(({ id }) => id === voiceOf(project, segment))
    if (!clip) return []
    const used = chosen.get(segment.id)
    const takes = validTakes(project, segment).filter(({ by, voiceId }) => !by && voiceId === clip.id)
    const reason = used && reasonFor({ mood: segment.mood, chosen: used, takes, clipPitch: pitchOf(clip.audio) })
    return [{ id: segment.id, segment, cost: actingScript(segment, project.wishes, dictionary).script.length, reason }]
  })
}

/** Which studio voice is this character: the one it was given, or a copy of its clip. */
export type SamePerson = { hired: string } | { copyOf: VoiceSample }

/**
 * The kept voice of the studio is the same person only when the clip that Pokka speaks from came from the studio too. Otherwise
 * (a ready voice, a recording, the library) the studio has to copy that clip.
 */
export function samePerson({ samples, studioVoices }: Project, character: string): SamePerson | undefined {
  const calm = sampleFor(samples, character, 'neutral')
  const hired = studioVoices[character]?.id
  if (hired && (!calm || calm.source === 'elevenlabs')) return { hired }
  return calm && { copyOf: calm }
}

/**
 * Another take of the segment with a sound that the studio made, beside those that are there. It stands in for the voice that
 * speaks the segment now, and is heard and measured like every take.
 */
export async function studioTake(project: Project, segment: Segment, make: (seed: number) => Promise<Samples>, words: string, recognizer: Recognizer, assess: Assess): Promise<Take> {
  const voice = voiceOf(project, segment)
  if (!voice) throw new Error(`«${segment.speaker}» هنوز صدا ندارد`)
  const seed = Math.max(0, ...(project.takes[segment.id] ?? []).map((take) => take.seed)) + 1
  const audio = trim(await make(seed))
  return { ...(await assess(words, audio, await recognizer.transcribe(audio), seed, voice)), by: 'elevenlabs' }
}

/** Takes of lines that the studio says as one talk, so that each speaker answers the one before. */
export async function actedTogether(project: Project, segments: readonly Segment[], voices: Readonly<Record<string, string>>, studio: VoiceStudio, dictionary: Dictionary, wordsOf: (segment: Segment) => string, recognizer: Recognizer, assess: Assess): Promise<Take[]> {
  const sounds = await studio.converse(segments.map((segment) => ({ voiceId: voices[segment.speaker]!, ...actingScript(segment, project.wishes, dictionary) })))
  const takes: Take[] = []
  for (const [i, segment] of segments.entries()) takes.push(await studioTake(project, segment, async () => sounds[i]!, wordsOf(segment), recognizer, assess))
  return takes
}

/** The take in which the studio acts the written line. */
export function actedTake(project: Project, segment: Segment, voiceId: string, studio: Performer, recognizer: Recognizer, assess: Assess): Promise<Take> {
  const hired = { ...project, studioVoices: { [segment.speaker]: { id: voiceId, description: '' } } }
  return studioTake(project, segment, (seed) => studio.perform(hired, segment, seed), studio.wordsOf(segment), recognizer, assess)
}
