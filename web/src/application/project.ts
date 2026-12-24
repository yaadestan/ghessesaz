import type { Samples } from '@/domain/audio/signal'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { chooseTakes } from '@/domain/production/selection'
import { mix, timeline, type Clip, type Edit, type Music } from '@/domain/production/timeline'
import { beatsOf, segmentsOf, spokenText, type Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { sampleFor } from '@/domain/casting/casting'
import type { Entry } from '@/domain/story/story'
import { respell, type Replacement } from '@/domain/text/lexicon'

/** A voice kept in the ElevenLabs account, so that new moods get the same voice. */
export interface StudioVoice {
  id: string
  description: string
}

/** Pokka with the characters' clips, or ElevenLabs with the voices it made for them. */
export type PerformerName = 'pokka' | 'elevenlabs'

export interface ProjectSummary {
  id: string
  title: string
  changedAt: number
}

/** Everything about one story, from its text to the takes of its lines. */
export interface Project extends ProjectSummary {
  source: string
  performer: PerformerName
  entries: Entry[]
  samples: VoiceSample[]
  studioVoices: Record<string, StudioVoice>
  cueSounds: Record<string, Samples>
  takes: Record<string, Take[]>
  /** The seed the user chose for a segment. */
  pins: Record<string, number>
  /** Spellings that the voice reads right, for words it misread; the text on the page stays as it is. */
  pronunciations: Replacement[]
  /** What the user asked the ElevenLabs actor for, by segment. */
  wishes: Record<string, string>
  edits: Record<string, Edit>
  music?: Music
}

export const newProject = (id: string): Project => ({
  id,
  title: '',
  changedAt: Date.now(),
  source: '',
  performer: 'pokka',
  entries: [],
  samples: [],
  studioVoices: {},
  cueSounds: {},
  takes: {},
  pins: {},
  pronunciations: [],
  wishes: {},
  edits: {},
})

const VOICE: Record<PerformerName, (project: Project, segment: Segment) => string | undefined> = {
  pokka: (project, { speaker, mood }) => sampleFor(project.samples, speaker, mood)?.id,
  elevenlabs: (project, { speaker }) => project.studioVoices[speaker]?.id,
}

/** The clip or the studio voice that would speak the segment now. */
export const voiceOf = (project: Project, segment: Segment) => VOICE[project.performer](project, segment)

/** The voices of the segment with every performer. */
export const voicesOf = (project: Project, segment: Segment) => Object.values(VOICE).map((find) => find(project, segment))

/** The takes made with the voice the segment would use now; takes of a replaced clip are out. */
export function validTakes(project: Project, segment: Segment): Take[] {
  const voiceId = voiceOf(project, segment)
  return (project.takes[segment.id] ?? []).filter((take) => take.voiceId === voiceId)
}

/** The take of every finished segment, chosen voice by voice. */
export function chosenTakes(project: Project): Map<string, Take> {
  const voices = Map.groupBy(segmentsOf(project.entries), (s) => voiceOf(project, s))
  const chosen = new Map<string, Take>()
  for (const [voiceId, segments] of voices) {
    if (!voiceId) continue
    const candidates = segments.map((s) => ({ segmentId: s.id, takes: validTakes(project, s), pinned: project.pins[s.id] }))
    for (const [id, take] of chooseTakes(candidates)) chosen.set(id, take)
  }
  return chosen
}

/** The words the performer gets for a segment. */
export const wordsOf = (project: Project, { text, mood }: Segment) => spokenText(respell(text, project.pronunciations), mood)

export function clipsOf(project: Project): Clip[] {
  const chosen = chosenTakes(project)
  return timeline(beatsOf(project.entries), (id) => chosen.get(id)?.audio ?? project.cueSounds[id], project.edits)
}

export const mixProject = (project: Project): Samples => mix(clipsOf(project), project.music)
