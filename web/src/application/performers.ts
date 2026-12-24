import type { Samples } from '@/domain/audio/signal'
import { sampleFor } from '@/domain/casting/casting'
import { directed } from '@/domain/casting/voiceBrief'
import { spokenText, type Segment } from '@/domain/production/segment'
import type { OnProgress, SpeechModel, VoiceLatents, VoiceStudio } from './ports'
import type { Project } from './project'

/** Whoever speaks the segments of a story. Listening, choosing and mixing are the same for all of them. */
export interface Performer {
  prepare(onProgress: OnProgress): Promise<void>
  perform(project: Project, segment: Segment, seed: number): Promise<Samples>
}

/** Speaks with the reference clips of the characters. */
export class ClipPerformer implements Performer {
  private readonly voices = new Map<string, VoiceLatents>()

  constructor(private readonly speech: SpeechModel) {}

  prepare(onProgress: OnProgress): Promise<void> {
    return this.speech.prepare(onProgress)
  }

  async perform(project: Project, segment: Segment, seed: number): Promise<Samples> {
    const sample = sampleFor(project.samples, segment.speaker, segment.mood)
    if (!sample) throw new Error(`«${segment.speaker}» صدای نمونه ندارد`)
    const voice = this.voices.get(sample.id) ?? (await this.speech.encodeVoice(sample.audio))
    this.voices.set(sample.id, voice)
    return this.speech.speak({ text: spokenText(segment.text, segment.mood), voice, seed })
  }
}

/** Has a paid studio act the whole story with the voices it made for the characters. */
export class StudioPerformer implements Performer {
  constructor(private readonly studio: VoiceStudio) {}

  async prepare(): Promise<void> {}

  async perform(project: Project, segment: Segment): Promise<Samples> {
    const voice = project.studioVoices[segment.speaker]
    if (!voice) throw new Error(`«${segment.speaker}» در ElevenLabs صدا ندارد`)
    return this.studio.act(voice.id, directed(spokenText(segment.text, segment.mood), segment.mood))
  }
}
