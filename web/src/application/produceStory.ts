import { seconds, trim, type Samples } from '@/domain/audio/signal'
import { segmentsOf, type Segment } from '@/domain/production/segment'
import { assess as assessHere, flaws, isSound, OWN_VOICE, type Take } from '@/domain/production/take'
import type { Performer } from './performers'
import { phrasingFor } from './phrasing'
import type { Assess, Recognizer } from './ports'
import { SAME_PERSON } from '@/domain/production/improve'
import { pitchOf } from '@/domain/casting/voiceSample'
import { SAME_VOICE } from '@/domain/casting/likeness'
import type { VoiceEar } from './settleVoices'
import { spokenFrom, validTakes, voiceOf, voicesOf, type Project } from './project'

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
/** Seconds; from a shorter call nobody can tell who it was. */
const TELLING = 1.5

export interface ProductionHooks {
  onSegment(segment: Segment): void | Promise<void>
  onTakes(segment: Segment, takes: Take[]): void | Promise<void>
}

/** Makes the takes of a story: perform, listen with the recogniser, measure, and try again what came out wrong. */
export class StoryProduction {
  constructor(
    private readonly performer: Performer,
    private readonly recognizer: Recognizer,
    private readonly assess: Assess = async (...take) => assessHere(...take),
    /** Without it, voices are told apart by their pitch only. */
    private readonly ear?: VoiceEar,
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
      await hooks.onSegment(segment)
      if (signal.aborted) return
      const made: Take[] = []
      try {
        await this.newTakes(project, segment, voiceId, effort, signal, made)
      } finally {
        // Neither a stop nor a failure may lose what is made, which can have cost credit.
        if (made.length && (!signal.aborted || made.length >= effort.wanted)) await hooks.onTakes(segment, this.keep(project, segment, made))
      }
    }
  }

  /** Fills `made`. The next take is performed while the last one is being listened to, unless enough of them may be sound. It goes on until one is surely the voice of the clip and asks what is a question. */
  private async newTakes(project: Project, segment: Segment, voiceId: string, { wanted, spare }: Effort, signal: AbortSignal, made: Take[]): Promise<void> {
    const text = this.performer.wordsOf(segment)
    const firstSeed = Math.max(0, ...(project.takes[segment.id] ?? []).map((take) => take.seed)) + 1
    const heard: Promise<Take>[] = []
    const clip = project.samples.find(({ id }) => id === voiceId)
    const from = clip && spokenFrom(project, clip)
    const pitch = from && pitchOf(from)
    const fits = (take: Take) => isSound(take) && !take.unasked && (take.likeness ?? 1) >= SAME_VOICE && (pitch === undefined || take.traits.pitch === undefined || Math.abs(take.traits.pitch - pitch) <= SAME_PERSON)
    const enough = () => made.filter(isSound).length >= wanted && made.some(fits)
    const listen = async (audio: Samples, seed: number): Promise<Take> => {
      const take = await this.listened(segment, text, audio, seed, voiceId)
      return this.ear && from && seconds(audio) >= TELLING ? { ...take, likeness: await this.ear.alike(audio, from) } : take
    }
    for (let i = 0; i < wanted + spare && !signal.aborted; ) {
      if (made.filter(isSound).length + heard.length < wanted || (!heard.length && !enough())) {
        const seed = firstSeed + i++
        const take = listen(trim(await this.performer.perform(project, segment, seed)), seed)
        take.catch(() => {}) // it is reported where it is awaited
        heard.push(take)
      } else if (heard.length) made.push(await heard.shift()!)
      else break
    }
    for (const take of heard) made.push(await take)
  }

  /** What was heard, and where its words are when the recogniser can tell. */
  private async listened(segment: Segment, text: string, audio: Samples, seed: number, voiceId: string): Promise<Take> {
    if (!this.recognizer.words) return this.assess(text, audio, await this.recognizer.transcribe(audio), seed, voiceId)
    const words = await this.recognizer.words(audio)
    const take = await this.assess(text, audio, words.map((word) => word.text).join(' '), seed, voiceId)
    return { ...take, words, missed: phrasingFor(segment, { audio, words }).missed }
  }

  /** The best of the new takes, and the earlier ones of every voice that the character still has, which the user may return to. */
  private keep(project: Project, segment: Segment, made: readonly Take[]): Take[] {
    const voices = voicesOf(project, segment.speaker)
    const earlier = (project.takes[segment.id] ?? []).filter(({ voiceId }) => voiceId === OWN_VOICE || voices.includes(voiceId))
    return [...earlier, ...made.toSorted((a, b) => flaws(a) - flaws(b)).slice(0, KEPT)]
  }
}
