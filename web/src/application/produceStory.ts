import { trim } from '@/domain/audio/signal'
import { segmentsOf, spokenText, type Segment } from '@/domain/production/segment'
import { assess, flaws, isSound, type Take } from '@/domain/production/take'
import type { Performer } from './performers'
import type { Recognizer } from './ports'
import { validTakes, voiceOf, voicesOf, type Project } from './project'

/** How many sound takes are wanted of a segment, and how many failed ones are accepted before giving up on it. */
export interface Effort {
  wanted: number
  spare: number
}

/** More takes leave more to choose from when a character's takes must share one pitch. A paid take is made again only once. */
export const EFFORTS = {
  quick: { wanted: 2, spare: 5 },
  careful: { wanted: 4, spare: 5 },
  paid: { wanted: 1, spare: 1 },
} as const satisfies Record<string, Effort>

const KEPT = 6

export interface ProductionHooks {
  onSegment(segment: Segment): void
  onTakes(segment: Segment, takes: Take[]): void | Promise<void>
}

/** Makes the takes of a story: perform, listen with the recogniser, measure, and try again what came out wrong. */
export class StoryProduction {
  constructor(
    private readonly performer: Performer,
    private readonly recognizer: Recognizer,
  ) {}

  /** Segments that still need takes; a story can be stopped and continued. */
  static remaining(project: Project): Segment[] {
    return segmentsOf(project.entries).filter((segment) => validTakes(project, segment).length === 0)
  }

  async run(project: Project, segments: readonly Segment[], effort: Effort, hooks: ProductionHooks, signal: AbortSignal): Promise<void> {
    for (const segment of segments) {
      if (signal.aborted) return
      const voiceId = voiceOf(project, segment)
      if (!voiceId) continue
      hooks.onSegment(segment)
      const made = await this.newTakes(project, segment, voiceId, effort, signal)
      if (!signal.aborted || made.filter(isSound).length >= effort.wanted) await hooks.onTakes(segment, this.keep(project, segment, made))
    }
  }

  private async newTakes(project: Project, segment: Segment, voiceId: string, { wanted, spare }: Effort, signal: AbortSignal): Promise<Take[]> {
    const text = spokenText(segment.text, segment.mood)
    const firstSeed = Math.max(0, ...(project.takes[segment.id] ?? []).map((take) => take.seed)) + 1
    const made: Take[] = []
    for (let i = 0; i < wanted + spare && made.filter(isSound).length < wanted && !signal.aborted; i++) {
      const audio = trim(await this.performer.perform(project, segment, firstSeed + i))
      made.push(assess(text, audio, await this.recognizer.transcribe(audio), firstSeed + i, voiceId))
    }
    return made
  }

  /** The best of the new takes, the earlier ones of this voice, and those of the other performer, which the user may return to. */
  private keep(project: Project, segment: Segment, made: readonly Take[]): Take[] {
    const voices = voicesOf(project, segment)
    const earlier = (project.takes[segment.id] ?? []).filter((take) => voices.includes(take.voiceId))
    return [...earlier, ...made.toSorted((a, b) => flaws(a) - flaws(b)).slice(0, KEPT)]
  }
}
