import { concat, seconds, silence, type Samples } from '@/domain/audio/signal'
import { atPauses, auditionText, divide, joined, type AuditionLine } from '@/domain/casting/audition'
import { directed, readable, READING, type Direction } from '@/domain/casting/voiceBrief'
import { cutReference, problemsOf, type SampleSource, type VoiceSample } from '@/domain/casting/voiceSample'
import type { Mood } from '@/domain/story/mood'
import type { Segment } from '@/domain/production/segment'
import { ACCURATE, isSound, type Take } from '@/domain/production/take'
import { similarity } from '@/domain/text/persian'
import type { Recognizer, VoicePreview, VoiceStudio } from './ports'
import type { VoiceEar } from './settleVoices'
import { SAME_CLIP } from '@/domain/casting/likeness'
import type { StudioVoice } from './project'

const TRIES = 2
/** Being the same person counts as much as reading well. */
const worth = ({ sample, accuracy }: { sample: VoiceSample; accuracy: number }) => accuracy + (sample.likeness ?? 0)

export const newSample = (character: string, mood: Mood, source: SampleSource, recording: Samples): VoiceSample => ({
  id: crypto.randomUUID(),
  character,
  mood,
  source,
  audio: cutReference(recording),
})

/** Characters the studio will charge for these clips. The real price depends on the plan. */
export const clipsCost = (clips: readonly Direction[]) => clips.reduce((sum, { script }) => sum + script.length, 0)

/** How much of a line must be heard in a piece of an audition for it to be that line. */
const RECOGNISED = 0.75

/** Characters the studio will charge for acting these segments. */
export const actingCost = (segments: readonly Segment[]) => segments.reduce((sum, { text, mood }) => sum + directed(text, mood).script.length, 0)

/** A studio needs 10 s to copy a voice and gets little better after a minute. */
const COPIED = { least: 30, most: 90 } // seconds

/** Enough of one voice for a copy of it: its clip, what it already said well in the story, and else some lines that it reads now. */
export async function recordingOf(clip: VoiceSample, takes: readonly Take[], read: (line: string) => Promise<Samples>): Promise<Samples> {
  const parts = [clip.audio]
  const length = () => parts.reduce((sum, part) => sum + seconds(part), 0)
  for (const take of takes) if (take.voiceId === clip.id && !take.by && isSound(take) && length() < COPIED.most) parts.push(take.audio)
  for (const line of READING) if (length() < COPIED.least) parts.push(await read(line))
  return concat(parts.flatMap((part) => [part, silence(0.4)]))
}

/** The best recording of a clip, and the others, which are paid for too. */
export interface Recorded {
  sample: VoiceSample
  spares: VoiceSample[]
}

/** Makes the reference clips of a character with a voice studio. */
export class StudioCasting {
  constructor(
    private readonly studio: VoiceStudio,
    private readonly recognizer: Recognizer,
    /** How words are written for the studio, so that it says them right. */
    private readonly spelled = (script: string) => script,
    private readonly ear?: VoiceEar,
  ) {}

  audition(description: string, lines: readonly AuditionLine[]): Promise<VoicePreview[]> {
    return this.studio.design(description, this.spelled(auditionText(lines)))
  }

  /** The clips of a character from the audition of its voice, which is paid for already. Lines that cannot be found in it are left out. */
  async clipsOf(character: string, audition: Samples, lines: readonly AuditionLine[]): Promise<VoiceSample[]> {
    const pieces = atPauses(audition)
    const heard: string[] = []
    for (const piece of pieces) heard.push(await this.recognizer.transcribe(piece))
    const clips: VoiceSample[] = []
    for (const [i, part] of divide(lines, heard).entries()) {
      if (part.from === part.to) continue
      const { mood, script } = lines[i]!
      const recording = joined(pieces, part)
      // Short pieces are heard badly; the whole line is heard better.
      const accuracy = Math.max(...[heard.slice(part.from, part.to).join(' '), await this.recognizer.transcribe(recording)].map((text) => similarity(readable(script), text)))
      if (accuracy >= RECOGNISED) clips.push(newSample(character, mood, 'elevenlabs', recording))
    }
    return clips
  }

  async hire(character: string, description: string, preview: VoicePreview): Promise<StudioVoice> {
    return { id: await this.studio.keep(preview, `ghessesaz ${character}`, description), description }
  }

  /** A voice of the studio that sounds like a recording. */
  copy(character: string, recording: Samples): Promise<string> {
    return this.studio.copy(`ghessesaz ${character}`, recording)
  }

  /** With how much it is like the calm clip. */
  async compared(sample: VoiceSample, calm: Samples | undefined): Promise<VoiceSample> {
    return this.ear && calm && sample.mood !== 'neutral' ? { ...sample, likeness: await this.ear.alike(sample.audio, calm) } : sample
  }

  /** One clip. The speech model repeats a clip's mistakes, so one that is misread, noisy or like somebody else than the calm clip is made once more. */
  async record(character: string, mood: Mood, voice: Pick<StudioVoice, 'id'>, brief: Direction, calm?: Samples): Promise<Recorded> {
    const made: { sample: VoiceSample; accuracy: number }[] = []
    for (let i = 0; i < TRIES; i++) {
      let recording: Samples
      try {
        recording = await this.studio.act(voice.id, { ...brief, script: this.spelled(brief.script) })
      } catch (problem) {
        // The first one is paid for: it is better than nothing.
        if (made.length) break
        throw problem
      }
      const accuracy = similarity(readable(brief.script), await this.recognizer.transcribe(recording))
      const clip = newSample(character, mood, 'elevenlabs', recording)
      const sample = await this.compared(clip, calm)
      made.push({ sample, accuracy })
      if (accuracy >= ACCURATE && !problemsOf(sample.audio).length && (sample.likeness ?? 1) >= SAME_CLIP) break
    }
    const [best, ...others] = made.sort((a, b) => worth(b) - worth(a))
    return { sample: best!.sample, spares: others.map(({ sample }) => sample) }
  }
}
