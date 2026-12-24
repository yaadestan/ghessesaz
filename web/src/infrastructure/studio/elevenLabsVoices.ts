import type { ListedVoice, VoicePage, VoiceQuestion, VoiceShelf } from '@/application/ports'
import { ElevenLabsApi, ElevenLabsError } from './elevenLabsApi'

const SIZE = '20'

interface Shared {
  public_owner_id: string
  voice_id: string
  name: string
  description?: string | null
  preview_url?: string | null
  gender?: string
  age?: string
  accent?: string
  language?: string | null
  use_case?: string
  descriptive?: string
  notice_period?: number | null
  rate?: number | null
  free_users_allowed?: boolean
  live_moderation_enabled?: boolean
  add_blocked_reason?: string | null
}

interface Own {
  voice_id: string
  name: string
  description?: string | null
  preview_url?: string | null
  labels?: Record<string, string>
  /** Set for a voice that came from the library, or that the user shares there. */
  sharing?: { notice_period?: number; rate?: number | null; live_moderation_enabled?: boolean } | null
}

const words = (...values: (string | null | undefined)[]) => values.filter((value): value is string => Boolean(value)).map((value) => value.replaceAll('_', ' '))

const fromShared = (voice: Shared): ListedVoice => ({
  id: voice.voice_id,
  owner: voice.public_owner_id,
  name: voice.name,
  about: voice.description ?? '',
  preview: voice.preview_url ?? undefined,
  labels: words(voice.language, voice.gender, voice.age, voice.accent, voice.use_case, voice.descriptive),
  notice: voice.notice_period ?? 0,
  rate: voice.rate ?? undefined,
  freeAllowed: voice.free_users_allowed,
  moderated: voice.live_moderation_enabled,
  blocked: voice.add_blocked_reason ?? undefined,
})

const fromOwn = ({ voice_id, name, description, preview_url, labels = {}, sharing }: Own): ListedVoice => ({
  id: voice_id,
  name,
  about: description ?? '',
  preview: preview_url ?? undefined,
  labels: words(...Object.values(labels)),
  notice: sharing?.notice_period,
  rate: sharing?.rate ?? undefined,
  moderated: sharing?.live_moderation_enabled,
})

/** Empty choices are not sent. */
const query = (values: Record<string, string | undefined>) => new URLSearchParams(Object.entries(values).filter((pair): pair is [string, string] => Boolean(pair[1]))).toString()

/** The voices of the account and of the public library of ElevenLabs. Listing costs nothing. */
export class ElevenLabsVoices implements VoiceShelf {
  private readonly api: ElevenLabsApi

  constructor(key: string) {
    this.api = new ElevenLabsApi(key)
  }

  async mine({ words: search, language, gender, age, useCase }: VoiceQuestion, after?: string): Promise<VoicePage> {
    const response = await this.api.ask(`v2/voices?${query({ page_size: SIZE, search: search.trim(), language, gender, age, use_cases: useCase, next_page_token: after })}`)
    const page = (await response.json()) as { voices: Own[]; has_more: boolean; next_page_token?: string | null }
    return { voices: page.voices.map(fromOwn), next: page.has_more ? (page.next_page_token ?? undefined) : undefined }
  }

  async shared({ words: search, language, gender, age, useCase }: VoiceQuestion, after = '0'): Promise<VoicePage> {
    const response = await this.api.ask(`shared-voices?${query({ page_size: SIZE, page: after, search: search.trim(), language, gender, age, use_cases: useCase })}`)
    const page = (await response.json()) as { voices: Shared[]; has_more: boolean }
    return { voices: page.voices.map(fromShared), next: page.has_more ? String(Number(after) + 1) : undefined }
  }

  async add({ id, owner }: ListedVoice, name: string): Promise<string> {
    if (!owner) return id
    try {
      return ((await (await this.api.ask(`voices/add/${owner}/${id}`, { new_name: name })).json()) as { voice_id: string }).voice_id
    } catch (problem) {
      // It is in the account already, under the id that it has in the library.
      if (problem instanceof ElevenLabsError && problem.code === 'voice_already_exists') return id
      throw problem
    }
  }
}
