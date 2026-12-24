import { VoiceGone, type StudioUsage, type VoicePreview, type VoiceStudio } from '@/application/ports'
import { RATE, type Samples } from '@/domain/audio/signal'
import { fromInt16, mp3, wav } from '../audio/codec'
import { ElevenLabsApi, ElevenLabsError } from './elevenLabsApi'
import type { Direction } from '@/domain/casting/voiceBrief'

const DESIGNER = 'eleven_ttv_v4' // it acts the tags of the text
const ACTOR = 'eleven_v4'
const CHANGER = 'eleven_voice_changer_v2' // the model that a request without one gets speaks only English
export const SIMILARITY = 0.85 // close to the voice, so that it stays one person in every mood
const FORMAT = 'output_format=pcm_24000' // nothing is lost to compression, and the speech model wants just this rate

const soundIn = (pcm: ArrayBuffer): Samples => fromInt16(new Int16Array(pcm, 0, Math.floor(pcm.byteLength / 2)))

/** Voices and acting of ElevenLabs. */
export class ElevenLabsStudio implements VoiceStudio {
  private readonly api: ElevenLabsApi

  constructor(key: string) {
    this.api = new ElevenLabsApi(key)
  }

  async usage(): Promise<StudioUsage> {
    const account = (await (await this.api.ask('user/subscription')).json()) as { character_count: number; character_limit: number; tier?: string; next_character_count_reset_unix?: number | null }
    return { used: account.character_count, limit: account.character_limit, plan: account.tier, resetsAt: account.next_character_count_reset_unix ? account.next_character_count_reset_unix * 1000 : undefined }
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

  act(voiceId: string, { script, stability }: Direction): Promise<Samples> {
    return this.speech(`text-to-speech/${voiceId}?${FORMAT}`, { text: script, model_id: ACTOR, language_code: 'fa', voice_settings: { stability, similarity_boost: SIMILARITY } })
  }

  async converse(lines: readonly (Direction & { voiceId: string })[]): Promise<Samples[]> {
    const body = {
      inputs: lines.map(({ script, voiceId }) => ({ text: script, voice_id: voiceId })),
      model_id: ACTOR,
      language_code: 'fa',
      // One setting for the whole talk: that of the freest line.
      settings: { stability: Math.min(...lines.map(({ stability }) => stability)), similarity: SIMILARITY },
    }
    const response = await this.ask(`text-to-dialogue/with-timestamps?${FORMAT}`, body)
    const talk = (await response.json()) as { audio_base64: string; voice_segments: { dialogue_input_index: number; start_time_seconds: number; end_time_seconds: number }[] }
    const spans = lines.map((_, line) => {
      const parts = talk.voice_segments.filter(({ dialogue_input_index }) => dialogue_input_index === line)
      if (!parts.length) throw new Error('ElevenLabs صدای همهٔ جمله‌ها را پس نداد. جمله‌ها را تک‌تک بساز.')
      return [Math.min(...parts.map((part) => part.start_time_seconds)), Math.max(...parts.map((part) => part.end_time_seconds))] as const
    })
    const sound = soundIn(Uint8Array.from(atob(talk.audio_base64), (c) => c.charCodeAt(0)).buffer)
    // Cut halfway between two lines, so that no breath or last sound is lost.
    const cut = (line: number) => (line === 0 ? 0 : line === lines.length ? sound.length : Math.round(((spans[line - 1]![1] + spans[line]![0]) / 2) * RATE))
    return lines.map((_, line) => sound.slice(cut(line), cut(line + 1)))
  }

  change(voiceId: string, recording: Samples, clean: boolean): Promise<Samples> {
    const form = new FormData()
    form.append('audio', wav(recording), 'line.wav')
    form.append('model_id', CHANGER)
    if (clean) form.append('remove_background_noise', 'true')
    return this.speech(`voice-changer/${voiceId}?${FORMAT}`, form)
  }

  /** A request whose answer is the sound itself, in a voice of the account. */
  private async speech(path: string, body: object | FormData): Promise<Samples> {
    return soundIn(await (await this.ask(path, body)).arrayBuffer())
  }

  /** A request that names voices of the account. */
  private ask(path: string, body: object | FormData): Promise<Response> {
    return this.api.ask(path, body).catch((problem: unknown) => {
      throw problem instanceof ElevenLabsError && problem.code === 'voice_not_found' ? new VoiceGone(problem.message) : problem
    })
  }
}
