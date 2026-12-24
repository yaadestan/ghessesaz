import type { Samples } from '@/domain/audio/signal'
import { directed } from '@/domain/casting/voiceBrief'
import { spokenText, type Segment } from '@/domain/production/segment'
import { actedText, plainText } from '@/domain/story/delivery'
import { respell } from '@/domain/text/lexicon'
import { pokkaText } from '@/domain/text/phonemes'
import { heardText, type Dictionary } from './dictionary'
import type { OnProgress, SpeechModel, VoiceLatents, VoiceStudio } from './ports'
import { clipOf, type Project } from './project'

/** Whoever speaks the segments of a story. Listening, choosing and mixing are the same for all of them. */
export abstract class Performer {
  /** The dictionary is asked for every time: a word that is corrected while the story is being made counts at once. */
  constructor(private readonly dictionaryNow: () => Dictionary) {}

  protected get dictionary(): Dictionary {
    return this.dictionaryNow()
  }

  abstract prepare(onProgress: OnProgress): Promise<void>
  abstract perform(project: Project, segment: Segment, seed: number): Promise<Samples>

  /** The words of a segment as they should be heard. */
  wordsOf({ text, mood, said }: Segment): string {
    return spokenText(heardText(plainText(text), this.dictionary, said), mood)
  }
}

/** Speaks with the reference clips of the characters. */
export class ClipPerformer extends Performer {
  private readonly voices = new Map<string, VoiceLatents>()

  constructor(private readonly speech: SpeechModel, dictionary: () => Dictionary) {
    super(dictionary)
  }

  prepare(onProgress: OnProgress): Promise<void> {
    return this.speech.prepare(onProgress)
  }

  async perform(project: Project, segment: Segment, seed: number): Promise<Samples> {
    const sample = clipOf(project, segment.speaker, segment.mood)
    if (!sample) throw new Error(`«${segment.speaker}» صدای نمونه ندارد`)
    const voice = this.voices.get(sample.id) ?? (await this.speech.encodeVoice(sample.audio))
    this.voices.set(sample.id, voice)
    const text = pokkaText(spokenText(respell(plainText(segment.text), this.dictionary, segment.said), segment.mood))
    return this.speech.speak({ text, voice, seed })
  }
}

/** Has a paid studio act the whole story with the voices it made for the characters. */
export class StudioPerformer extends Performer {
  constructor(private readonly studio: VoiceStudio, dictionary: () => Dictionary) {
    super(dictionary)
  }

  async prepare(): Promise<void> {}

  async perform(project: Project, segment: Segment): Promise<Samples> {
    const voice = project.studioVoices[segment.speaker]
    if (!voice) throw new Error(`«${segment.speaker}» در ElevenLabs صدا ندارد`)
    // A sound that the line itself gives a word comes before the dictionary.
    const text = spokenText(respell(actedText(segment.text), this.dictionary, segment.said), segment.mood)
    return this.studio.act(voice.id, directed(text, segment.mood, project.wishes[segment.id]))
  }
}
