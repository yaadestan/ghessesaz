import type { Samples } from '@/domain/audio/signal'
import type { Score } from '@/domain/production/timeline'
import type { Ambience, Cue } from '@/domain/story/story'
import type { SoundGenerator, SoundRequest } from './ports'
import type { Project } from './project'

export type Sounding = Cue | Ambience

/** Something the script describes: a sound of a scene, or the music of one place. */
export interface SoundJob {
  /** Of the entry, or the place of the music. */
  id: string
  name: string
  score?: Score
  request: SoundRequest
}

const BACKGROUND_SECONDS = 20 // it is repeated for as long as the scene lasts
const SCORES: readonly Score[] = ['intro', 'music', 'outro']

export const jobOf = (entry: Sounding): SoundJob => ({
  id: entry.id,
  name: entry.label,
  request: { kind: entry.kind === 'cue' ? 'effect' : 'ambience', prompt: entry.prompt ?? '', seconds: entry.kind === 'cue' ? entry.seconds : BACKGROUND_SECONDS, loop: entry.kind === 'ambience' },
})

export interface DescribedSound extends SoundJob {
  /** The sound itself, once there is one. */
  made?: Samples
}

/** Every sound of the story and all the music that is there or described, in the order of the script. */
export function describedSounds({ entries, cueSounds, notes, ...project }: Project): DescribedSound[] {
  const sounds = entries.filter((entry): entry is Sounding => entry.kind === 'cue' || (entry.kind === 'ambience' && Boolean(entry.label)))
  const music = SCORES.flatMap((score): DescribedSound[] => {
    const note = notes.music[score]
    const there = project[score]
    if (!note && !there) return []
    return [{ id: score, name: there?.name ?? note!.name, score, made: there?.sound, request: { kind: 'music', prompt: note?.prompt ?? '', seconds: note?.seconds ?? 0, loop: score === 'music' } }]
  })
  return [...sounds.map((entry) => ({ ...jobOf(entry), made: cueSounds[entry.id] })), ...music]
}

/** What the script describes and does not have yet. */
export const soundsToMake = (project: Project): SoundJob[] =>
  describedSounds(project).flatMap(({ made, ...job }) => (made || !job.request.prompt ? [] : [job]))

/** Makes them one after another; the same description is made only once. */
export async function makeSounds(generator: SoundGenerator, jobs: readonly SoundJob[], onStart: (job: SoundJob) => void, onSound: (job: SoundJob, sound: Samples) => Promise<void>): Promise<void> {
  const made = new Map<string, Samples>()
  for (const job of jobs) {
    if (!job.request.prompt) continue
    onStart(job)
    const key = JSON.stringify(job.request)
    const sound = made.get(key) ?? (await generator.generate(job.request))
    made.set(key, sound)
    await onSound(job, sound)
  }
}
