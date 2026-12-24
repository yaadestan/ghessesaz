import type { SoundGenerator, SoundRequest } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { ElevenLabsApi } from './elevenLabsApi'

const within = (seconds: number, shortest: number, longest: number) => Math.max(shortest, Math.min(longest, seconds))

/** Sound effects, backgrounds, and music without singing, by ElevenLabs. */
export class ElevenLabsSounds implements SoundGenerator {
  private readonly api: ElevenLabsApi

  constructor(
    key: string,
    private readonly decode: (file: ArrayBuffer) => Promise<Samples>,
  ) {
    this.api = new ElevenLabsApi(key)
  }

  async generate({ kind, prompt, seconds, loop }: SoundRequest): Promise<Samples> {
    const response =
      kind === 'music'
        ? await this.api.ask('music', { prompt, model_id: 'music_v2_5', music_length_ms: Math.round(within(seconds, 3, 600) * 1000), force_instrumental: true })
        : await this.api.ask('sound-generation?output_format=mp3_44100_128', { text: prompt, model_id: 'eleven_text_to_sound_v3', duration_seconds: within(seconds, 0.5, 30), loop })
    return this.decode(await response.arrayBuffer())
  }
}
