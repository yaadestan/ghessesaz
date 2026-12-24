import { afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceGone } from '@/application/ports'
import { changerCost } from '@/domain/production/improve'
import { ElevenLabsRecognizer } from '@/infrastructure/studio/elevenLabsRecognizer'
import { ElevenLabsStudio } from '@/infrastructure/studio/elevenLabsStudio'
import { ElevenLabsSounds } from '@/infrastructure/studio/elevenLabsSounds'
import { ElevenLabsApi } from '@/infrastructure/studio/elevenLabsApi'
import { ElevenLabsVoices } from '@/infrastructure/studio/elevenLabsVoices'

/** A fake of the service: it answers as the OpenAPI description says, and remembers what it was asked. Nothing leaves the computer. */
function answers(...replies: (Response | Error)[]) {
  const calls = vi.fn(async (_url: string, _init?: RequestInit) => {
    const reply = replies.shift() ?? Response.json({})
    if (reply instanceof Error) throw reply
    return reply
  })
  vi.stubGlobal('fetch', calls)
  return calls
}
const refusal = (status: number, detail: object) => Response.json({ detail }, { status })
afterEach(() => vi.unstubAllGlobals())

describe('what goes wrong is said in Persian', () => {
  const ask = () => new ElevenLabsApi('k').ask('user/subscription')

  it.each([
    [refusal(401, { status: 'missing_permissions', message: 'The API key you used is missing the permission voices_read to execute this operation.' }), 'Voices (Read)'],
    [refusal(401, { status: 'invalid_api_key', message: 'Invalid API key' }), 'کلید پذیرفته نشد'],
    [refusal(402, { type: 'payment_required', code: 'insufficient_credits', message: 'no' }), 'اعتبار'],
    [refusal(429, { type: 'rate_limit_error', code: 'rate_limit_exceeded', message: 'slow' }), 'یک دقیقه صبر کن'],
    [refusal(429, { type: 'rate_limit_error', code: 'concurrent_limit_exceeded', message: 'busy' }), 'هم‌زمان'],
    [refusal(403, { code: 'subscription_required', message: 'upgrade' }), 'پلن'],
    [new TypeError('Failed to fetch'), 'وصل نشدم'],
  ])('%#', async (reply, words) => {
    answers(reply)
    await expect(ask()).rejects.toThrow(words)
  })

  it('a path without a version is one of v1, and the key goes in the header', async () => {
    const calls = answers()
    await ask()
    expect(calls.mock.calls[0]![0]).toBe('https://api.elevenlabs.io/v1/user/subscription')
    expect(calls.mock.calls[0]![1]!.headers).toMatchObject({ 'xi-api-key': 'k' })
  })
})

describe('the voices', () => {
  const shelf = new ElevenLabsVoices('k')

  it('of the public library come with their restrictions, page by page', async () => {
    const calls = answers(Response.json({ has_more: true, voices: [{ public_owner_id: 'o', voice_id: 'v', name: 'N', gender: 'female', age: 'middle_aged', language: 'fa', preview_url: 'https://x/p.mp3', notice_period: null, rate: 2, free_users_allowed: false, live_moderation_enabled: true }] }))
    const page = await shelf.shared({ words: ' قصه ', language: 'fa' }, '1')
    expect(calls.mock.calls[0]![0]).toBe('https://api.elevenlabs.io/v1/shared-voices?page_size=20&page=1&search=%D9%82%D8%B5%D9%87&language=fa')
    expect(page.next).toBe('2')
    expect(page.voices[0]).toMatchObject({ id: 'v', owner: 'o', labels: ['fa', 'female', 'middle aged'], notice: 0, rate: 2, freeAllowed: false, moderated: true, preview: 'https://x/p.mp3' })
  })

  it('of the account are asked from v2', async () => {
    const calls = answers(Response.json({ has_more: false, next_page_token: null, voices: [{ voice_id: 'v', name: 'N', labels: { gender: 'male', use_case: 'narrative_story' } }] }))
    const page = await shelf.mine({ words: '' })
    expect(calls.mock.calls[0]![0]).toBe('https://api.elevenlabs.io/v2/voices?page_size=20')
    expect(page).toMatchObject({ next: undefined, voices: [{ id: 'v', labels: ['male', 'narrative story'] }] })
  })

  it('are added under the public id of who shares them; a voice of the account needs no adding', async () => {
    const calls = answers(Response.json({ voice_id: 'mine' }), refusal(400, { status: 'voice_already_exists', message: 'there' }))
    const voice = { id: 'v', owner: 'o', name: 'N', about: '', labels: [] }
    expect(await shelf.add(voice, 'name')).toBe('mine')
    expect(calls.mock.calls[0]![0]).toBe('https://api.elevenlabs.io/v1/voices/add/o/v')
    expect(JSON.parse(String(calls.mock.calls[0]![1]!.body))).toEqual({ new_name: 'name' })
    expect(await shelf.add(voice, 'name')).toBe('v')
    expect(await shelf.add({ ...voice, owner: undefined }, 'name')).toBe('v')
    expect(calls).toHaveBeenCalledTimes(2)
  })
})

describe('the voice changer', () => {
  it('sends the recording to the v2 model and asks for lossless sound', async () => {
    const calls = answers(new Response(new Int16Array([0, 32767]).buffer), refusal(404, { status: 'voice_not_found', message: 'gone' }))
    const studio = new ElevenLabsStudio('k')
    expect(await studio.change('v', new Float32Array(2400), true)).toHaveLength(2)
    const [url, init] = calls.mock.calls[0]!
    expect(url).toBe('https://api.elevenlabs.io/v1/voice-changer/v?output_format=pcm_24000')
    const form = init!.body as FormData
    expect([form.get('model_id'), form.get('remove_background_noise'), (form.get('audio') as File).name]).toEqual(['eleven_voice_changer_v2', 'true', 'line.wav'])
    await expect(studio.change('v', new Float32Array(2400), false)).rejects.toBeInstanceOf(VoiceGone)
  })

  it('is charged by the minute', () => {
    expect([changerCost(3), changerCost(60), changerCost(90)]).toEqual([50, 1000, 1500])
  })
})

it('the voice isolator sends the recording and gives back what the service answers', async () => {
  const calls = answers(new Response(new Uint8Array(4)))
  const clean = await new ElevenLabsSounds('k', async () => new Float32Array(7)).isolate(new Float32Array(2400))
  expect(clean).toHaveLength(7)
  expect(calls.mock.calls[0]![0]).toBe('https://api.elevenlabs.io/v1/audio-isolation')
  expect((calls.mock.calls[0]![1]!.body as FormData).get('audio')).toBeInstanceOf(File)
})

it('sound effects take looping and how closely to follow; looping music is asked for as a loop', async () => {
  const calls = answers()
  const sounds = new ElevenLabsSounds('k', async () => new Float32Array(1))
  await sounds.generate({ kind: 'ambience', prompt: 'rain', seconds: 45, loop: true, influence: 0.7 })
  await sounds.generate({ kind: 'music', prompt: 'santur', seconds: 60, loop: true })
  await sounds.generate({ kind: 'music', prompt: 'santur', seconds: 12, loop: false })
  const [effect, music, intro] = calls.mock.calls.map(([, init]) => JSON.parse(String(init!.body)) as Record<string, unknown>)
  expect(effect).toEqual({ text: 'rain', model_id: 'eleven_text_to_sound_v3', duration_seconds: 30, loop: true, prompt_influence: 0.7 })
  expect(music).toMatchObject({ music_length_ms: 60_000, force_instrumental: true, generation_mode: 'loop' })
  expect(intro).not.toHaveProperty('generation_mode')
})

it('says several lines as one talk and gives each line its part of the sound', async () => {
  const pcm = new Int16Array(4 * 24_000).fill(1000)
  const calls = answers(Response.json({
    audio_base64: Buffer.from(pcm.buffer).toString('base64'),
    voice_segments: [{ dialogue_input_index: 0, start_time_seconds: 0, end_time_seconds: 1 }, { dialogue_input_index: 1, start_time_seconds: 2, end_time_seconds: 4 }],
  }))
  const sounds = await new ElevenLabsStudio('k').converse([{ voiceId: 'a', script: 'سلام', stability: 0.5 }, { voiceId: 'b', script: 'درود', stability: 0 }])
  expect(sounds.map((sound) => sound.length)).toEqual([36_000, 60_000])
  const [url, init] = calls.mock.calls[0]!
  expect(String(url)).toContain('/v1/text-to-dialogue/with-timestamps?output_format=pcm_24000')
  expect(JSON.parse(String(init!.body))).toMatchObject({ inputs: [{ text: 'سلام', voice_id: 'a' }, { text: 'درود', voice_id: 'b' }], model_id: 'eleven_v4', settings: { stability: 0 } })
})

it('hears a take with Scribe, in Persian and without sound tags', async () => {
  const calls = answers(Response.json({ text: ' سلام ', words: [] }))
  expect(await new ElevenLabsRecognizer('k').transcribe(new Float32Array(2400))).toBe('سلام')
  const form = calls.mock.calls[0]![1]!.body as FormData
  expect([form.get('model_id'), form.get('language_code'), form.get('tag_audio_events')]).toEqual(['scribe_v3', 'fa', 'false'])
})
