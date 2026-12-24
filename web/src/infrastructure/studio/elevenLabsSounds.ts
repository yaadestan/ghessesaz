import type { SoundCleaner, SoundGenerator, SoundRequest } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { wav } from '../audio/codec'
import { ElevenLabsApi } from './elevenLabsApi'

const within = (seconds: number, shortest: number, longest: number) => Math.max(shortest, Math.min(longest, seconds))

/** Sound effects, backgrounds, music without singing, and clean voices, by ElevenLabs. */
export class ElevenLabsSounds implements SoundGenerator, SoundCleaner {
  private readonly api: ElevenLabsApi

  constructor(
    key: string,
    private readonly decode: (file: ArrayBuffer) => Promise<Samples>,
  ) {
    this.api = new ElevenLabsApi(key)
  }

  async isolate(recording: Samples): Promise<Samples> {
    const form = new FormData()
    form.append('audio', wav(recording), 'recording.wav')
    return this.decode(await (await this.api.ask('audio-isolation', form)).arrayBuffer())
  }

  async generate({ kind, prompt, seconds, loop, influence }: SoundRequest): Promise<Samples> {
    const response =
      kind === 'music'
        ? await this.api.ask('music', { prompt, model_id: 'music_v2_5', music_length_ms: Math.round(within(seconds, 3, 600) * 1000), force_instrumental: true, ...(loop && { generation_mode: 'loop' }) })
        : await this.api.ask('sound-generation?output_format=mp3_44100_128', { text: prompt, model_id: 'eleven_text_to_sound_v3', duration_seconds: within(seconds, 0.5, 30), loop, ...(influence !== undefined && { prompt_influence: influence }) })
    return this.decode(await response.arrayBuffer())
  }
}
