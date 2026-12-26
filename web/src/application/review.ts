import type { Samples } from '@/domain/audio/signal'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import { segmentsOf, type Segment } from '@/domain/production/segment'
import { needsTimes, phrasingFor } from './phrasing'
import { chosenTakes, takeKey, type Project } from './project'
import { lineQuality, type Flag } from './qualityReport'

/** A line that should be listened to, and why. */
export interface Doubt {
  segment: Segment
  take: Take
  flags: readonly Flag[]
  score: number
}

const found = new WeakMap<Samples, { how: string; flags: readonly Flag[]; score: number }>()
/** The lines whose sound may be wrong, the worst first. What the user chose or said themselves is taken as right. */
export function* doubts(project: Project): Generator<Doubt | undefined> {
  const chosen = chosenTakes(project)
  const clips = project.samples.map(({ id }) => id).join()
  for (const segment of segmentsOf(project.entries)) {
    const take = chosen.get(segment.id)
    if (!take || take.voiceId === OWN_VOICE || segment.id in project.pins) continue
    const how = `${segment.id}|${takeKey(take)}|${clips}`
    const known = found.get(take.audio)
    if (known?.how !== how) {
      const { flags, score } = lineQuality(project, segment, take)
      found.set(take.audio, { how, flags: flags.filter((flag) => flag !== 'not made'), score })
    }
    const { flags, score } = found.get(take.audio)!
    yield flags.length ? { segment, take, flags, score } : undefined
  }
}

/** The takes in use whose words have no times yet: they were made before the program kept them. */
export const untimed = (project: Project): { segment: Segment; take: Take }[] => {
  if (project.performer !== 'pokka') return []
  const chosen = chosenTakes(project)
  return segmentsOf(project.entries).flatMap((segment) => {
    const take = chosen.get(segment.id)
    return take && needsTimes(take) ? [{ segment, take }] : []
  })
}
export const withTimes = (segment: Segment, take: Take, words: NonNullable<Take['words']>): Take => ({ ...take, words, missed: phrasingFor(segment, { audio: take.audio, words }).missed })
