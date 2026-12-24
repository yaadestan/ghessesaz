import type { Samples } from '@/domain/audio/signal'
import { auditionText, briefFor, directed, readable, type VoiceBrief } from '@/domain/casting/voiceBrief'
import { cutReference, problemsOf, type SampleSource, type VoiceSample } from '@/domain/casting/voiceSample'
import type { Mood } from '@/domain/story/mood'
import type { Segment } from '@/domain/production/segment'
import { ACCURATE } from '@/domain/production/take'
import { similarity } from '@/domain/text/persian'
import type { Recognizer, VoicePreview, VoiceStudio } from './ports'
import type { StudioVoice } from './project'

const TRIES = 2

export const newSample = (character: string, mood: Mood, source: SampleSource, recording: Samples): VoiceSample => ({
  id: crypto.randomUUID(),
  character,
  mood,
  source,
  audio: cutReference(recording),
})

/** Characters the studio will charge for a new voice with these moods. The real price depends on the plan. */
export const studioCost = (character: string, moods: readonly Mood[], hasVoice: boolean) =>
  (hasVoice ? 0 : auditionText().length) + moods.reduce((sum, mood) => sum + briefFor(character, mood).script.length, 0)

/** Characters the studio will charge for acting these segments. */
export const actingCost = (segments: readonly Segment[]) => segments.reduce((sum, { text, mood }) => sum + directed(text, mood).script.length, 0)

/** Makes the reference clips of a character with a voice studio. */
export class StudioCasting {
  constructor(
    private readonly studio: VoiceStudio,
    private readonly recognizer: Recognizer,
  ) {}

  audition(description: string): Promise<VoicePreview[]> {
    return this.studio.design(description)
  }

  async hire(character: string, description: string, preview: VoicePreview): Promise<StudioVoice> {
    return { id: await this.studio.keep(preview, `ghessesaz ${character}`, description), description }
  }

  /** One clip. The speech model repeats a clip's mistakes, so a misread or noisy one is made once more. */
  async record(character: string, mood: Mood, voice: StudioVoice, brief: VoiceBrief): Promise<VoiceSample> {
    let best: { sample: VoiceSample; accuracy: number } | undefined
    for (let i = 0; i < TRIES; i++) {
      const recording = await this.studio.act(voice.id, brief)
      const accuracy = similarity(readable(brief.script), await this.recognizer.transcribe(recording))
      const sample = newSample(character, mood, 'elevenlabs', recording)
      if (!best || accuracy > best.accuracy) best = { sample, accuracy }
      if (accuracy >= ACCURATE && !problemsOf(sample.audio).length) break
    }
    return best!.sample
  }
}
