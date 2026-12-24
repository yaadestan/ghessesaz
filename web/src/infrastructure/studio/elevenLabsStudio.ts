import { VoiceGone, type StudioUsage, type VoicePreview, type VoiceStudio } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { fromInt16, mp3 } from '../audio/codec'
import { ElevenLabsApi, ElevenLabsError } from './elevenLabsApi'
import type { Direction } from '@/domain/casting/voiceBrief'

const DESIGNER = 'eleven_ttv_v4' // it acts the tags of the text
const ACTOR = 'eleven_v4'
const SIMILARITY = 0.85 // close to the voice, so that it stays one person in every mood
const FORMAT = 'output_format=pcm_24000' // nothing is lost to compression, and the speech model wants just this rate

const soundIn = (pcm: ArrayBuffer): Samples => fromInt16(new Int16Array(pcm, 0, Math.floor(pcm.byteLength / 2)))

/** Voices and acting of ElevenLabs. */
export class ElevenLabsStudio implements VoiceStudio {
  private readonly api: ElevenLabsApi

  constructor(key: string) {
    this.api = new ElevenLabsApi(key)
  }

  async usage(): Promise<StudioUsage> {
    const account = (await (await this.api.ask('user/subscription')).json()) as { character_count: number; character_limit: number }
    return { used: account.character_count, limit: account.character_limit }
  }

  async design(description: string, text: string): Promise<VoicePreview[]> {
    const response = await this.api.ask(`text-to-voice/design?${FORMAT}`, { voice_description: description, text, model_id: DESIGNER })
    const { previews } = (await response.json()) as { previews: { generated_voice_id: string; audio_base_64: string }[] }
    return previews.map((preview) => ({ id: preview.generated_voice_id, audio: soundIn(Uint8Array.from(atob(preview.audio_base_64), (c) => c.charCodeAt(0)).buffer) }))
  }

  async keep(preview: VoicePreview, name: string, description: string): Promise<string> {
    const response = await this.api.ask('text-to-voice', { voice_name: name, voice_description: description, generated_voice_id: preview.id })
    return ((await response.json()) as { voice_id: string }).voice_id
  }

  async copy(name: string, recording: Samples): Promise<string> {
    const form = new FormData()
    form.append('name', name)
    form.append('files', mp3(recording, undefined, 160), 'voice.mp3')
    const voice = (await (await this.api.ask('voices/add', form)).json()) as { voice_id: string; requires_verification: boolean }
    if (voice.requires_verification) throw new Error('ElevenLabs برای این صدا تأیید هویت می‌خواهد. در سایت خودشان، بخش Voices، تأییدش کن.')
    return voice.voice_id
  }

  async act(voiceId: string, { script, stability }: Direction): Promise<Samples> {
    const response = await this.api
      .ask(`text-to-speech/${voiceId}?${FORMAT}`, {
        text: script,
        model_id: ACTOR,
        language_code: 'fa',
        voice_settings: { stability, similarity_boost: SIMILARITY },
      })
      .catch((problem: unknown) => {
        throw problem instanceof ElevenLabsError && problem.code === 'voice_not_found' ? new VoiceGone(problem.message) : problem
      })
    return soundIn(await response.arrayBuffer())
  }
}
