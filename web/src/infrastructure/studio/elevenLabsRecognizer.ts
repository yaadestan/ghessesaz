import type { Recognizer } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { wav } from '../audio/codec'
import { ElevenLabsApi } from './elevenLabsApi'

const SCRIBE = 'scribe_v3'

/** Speech to text of ElevenLabs: paid by the length of the sound, and finer than the built-in recogniser. */
export class ElevenLabsRecognizer implements Recognizer {
  private readonly api: ElevenLabsApi

  constructor(key: string) {
    this.api = new ElevenLabsApi(key)
  }

  async prepare(): Promise<void> {}

  async transcribe(sound: Samples): Promise<string> {
    const form = new FormData()
    form.append('model_id', SCRIBE)
    form.append('file', wav(sound), 'take.wav')
    form.append('language_code', 'fa')
    form.append('tag_audio_events', 'false') // "(laughter)" is not a word of the line
    form.append('numbers_format', 'words')
    return ((await (await this.api.ask('speech-to-text', form)).json()) as { text: string }).text.trim()
  }
}
