import type { Samples } from '@/domain/audio/signal'
import { hisses } from '@/domain/audio/acoustics'
import { likeness, SETTLING, type VoicePrint } from '@/domain/casting/likeness'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { similarity } from '@/domain/text/persian'
import { ACCURATE } from '@/domain/production/take'
import type { Segment } from '@/domain/production/segment'
import { clipOf, type Project } from './project'
import type { Recognizer, SpeechModel, VoiceMemory, VoicePrinter } from './ports'

const SEEDS = 4
const GOOD = 0.62 // so like the clip that looking further is not worth the time

/** The clips that these are spoken from and that are not settled yet. The calm one of a character comes first, because the others are settled to it. */
export function unsettled(project: Project, segments: readonly Segment[]): VoiceSample[] {
  const clips = segments.flatMap(({ speaker, mood }) => [clipOf(project, speaker, 'neutral') ?? [], clipOf(project, speaker, mood) ?? []].flat())
  return [...new Set(clips)].filter(({ id }) => !project.settled?.[id])
}

/** Knows voices apart, and asks for the print of a sound only once. */
export class VoiceEar {
  private readonly prints = new WeakMap<Samples, Promise<VoicePrint>>()

  constructor(private readonly printer: VoicePrinter) {}

  print(sound: Samples): Promise<VoicePrint> {
    const known = this.prints.get(sound) ?? this.printer.print(sound)
    this.prints.set(sound, known)
    known.catch(() => this.prints.delete(sound))
    return known
  }
  async alike(one: Samples, other: Samples): Promise<number> {
    return likeness(await this.print(one), await this.print(other))
  }
}

interface Calm {
  clip: Samples
  settled: Samples
}

/**
 * The speech model copies a clip loosely: from one sentence to the next it can sound like somebody else. What it says itself it copies much better.
 * So it first reads a few lines from the clip, and the one that is most like the character becomes what the whole story is spoken from.
 */
export class VoiceSettler {
  constructor(
    private readonly speech: SpeechModel,
    private readonly recognizer: Recognizer,
    private readonly ear: VoiceEar,
    private readonly memory: VoiceMemory,
  ) {}

  /**
   * The clip itself where nothing better was found, and nothing when it was stopped.
   * @param calm the calm clip of the character, and what it was settled to; a mood should be the same person as both.
   */
  async settle(clip: VoiceSample, calm: Calm | undefined, signal: AbortSignal, onProgress: (share: number) => void = () => {}): Promise<Samples | undefined> {
    const search = { sounds: [clip.audio, ...(calm ? [calm.clip, calm.settled] : [])], how: JSON.stringify([SETTLING[clip.mood], SEEDS, GOOD]) }
    // Without the memory it only takes longer.
    const known = await this.memory.find(search).catch(() => undefined)
    if (known) return known
    const found = await this.look(clip, calm, signal, onProgress)
    if (signal.aborted) return undefined
    const settled = found ?? clip.audio
    await this.memory.keep(search, settled).catch(() => {})
    return settled
  }

  private async look(clip: VoiceSample, calm: Calm | undefined, signal: AbortSignal, onProgress: (share: number) => void): Promise<Samples | undefined> {
    const voices = [clip.audio, ...(calm ? [calm.settled] : [])]
    let best: { like: number; sound: Samples } | undefined
    const tries = voices.length * SETTLING[clip.mood].length * SEEDS
    let tried = 0
    for (const voice of voices) {
      const latents = await this.speech.encodeVoice(voice)
      for (const text of SETTLING[clip.mood]) {
        for (let seed = 1; seed <= SEEDS; seed++) {
          if (signal.aborted) return undefined
          onProgress(tried++ / tries)
          const sound = await this.speech.speak({ text, voice: latents, seed })
          const like = calm ? ((await this.ear.alike(sound, calm.clip)) + (await this.ear.alike(sound, calm.settled))) / 2 : await this.ear.alike(sound, clip.audio)
          if ((best && like <= best.like) || hisses(sound) || similarity(text, await this.recognizer.transcribe(sound)) < ACCURATE) continue
          best = { like, sound }
          if (like >= GOOD) return sound
        }
      }
    }
    return best?.sound
  }
}
