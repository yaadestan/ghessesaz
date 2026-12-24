import type { StudioUsage, VoicePreview, VoiceStudio } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { auditionText, type Direction } from '@/domain/casting/voiceBrief'

const API = 'https://api.elevenlabs.io/v1'
const DESIGNER = 'eleven_ttv_v3'
const ACTOR = 'eleven_v4'
const SIMILARITY = 0.75

/** ElevenLabs, called straight from the page with the user's own key. The key goes nowhere else. */
export class ElevenLabsStudio implements VoiceStudio {
  constructor(
    private readonly key: string,
    private readonly decode: (file: ArrayBuffer) => Promise<Samples>,
  ) {}

  async usage(): Promise<StudioUsage> {
    const account = (await (await this.ask('user/subscription')).json()) as { character_count: number; character_limit: number }
    return { used: account.character_count, limit: account.character_limit }
  }

  async design(description: string): Promise<VoicePreview[]> {
    const response = await this.ask('text-to-voice/design', { voice_description: description, text: auditionText(), model_id: DESIGNER })
    const { previews } = (await response.json()) as { previews: { generated_voice_id: string; audio_base_64: string }[] }
    return Promise.all(
      previews.map(async (preview) => ({
        id: preview.generated_voice_id,
        audio: await this.decode(Uint8Array.from(atob(preview.audio_base_64), (c) => c.charCodeAt(0)).buffer),
      })),
    )
  }

  async keep(preview: VoicePreview, name: string, description: string): Promise<string> {
    const response = await this.ask('text-to-voice', { voice_name: name, voice_description: description, generated_voice_id: preview.id })
    return ((await response.json()) as { voice_id: string }).voice_id
  }

  async act(voiceId: string, { script, stability }: Direction): Promise<Samples> {
    const response = await this.ask(`text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      text: script,
      model_id: ACTOR,
      language_code: 'fa',
      voice_settings: { stability, similarity_boost: SIMILARITY },
    })
    return this.decode(await response.arrayBuffer())
  }

  private async ask(path: string, body?: object): Promise<Response> {
    const response = await fetch(`${API}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'xi-api-key': this.key, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    })
    if (response.ok) return response
    const detail = await response.json().then(({ detail }: { detail?: { message?: string } | string }) => detail, () => undefined)
    throw new Error(`ElevenLabs: ${(typeof detail === 'string' ? detail : detail?.message) ?? `HTTP ${response.status}`}`)
  }
}
