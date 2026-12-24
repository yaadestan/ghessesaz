import { afterEach, expect, it, vi } from 'vitest'
import { StudioCasting } from '@/application/castVoices'
import type { VoiceStudio } from '@/application/ports'
import { atPauses, auditionLines, auditionText, divide } from '@/domain/casting/audition'
import { briefFor, readable } from '@/domain/casting/voiceBrief'
import { concat, RATE, seconds, silence, type Samples } from '@/domain/audio/signal'
import { MOOD_IDS } from '@/domain/story/mood'
import { voice } from './sounds'
import { ElevenLabsStudio } from '@/infrastructure/studio/elevenLabsStudio'

afterEach(() => vi.unstubAllGlobals())

const briefOf = (mood: (typeof MOOD_IDS)[number]) => briefFor('ربات', mood)
const tone = (length: number): Samples => Float32Array.from({ length: length * RATE }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / RATE))

it('an audition has the moods of the story, and enough text to judge a voice by', () => {
  expect(auditionLines(['neutral', 'sad', 'afraid'], briefOf).map(({ mood }) => mood)).toEqual(['neutral', 'sad', 'afraid'])
  expect(auditionText(auditionLines([], briefOf)).length).toBeGreaterThanOrEqual(100)
  const all = auditionLines(MOOD_IDS, briefOf)
  expect(all).toHaveLength(MOOD_IDS.length)
  expect(auditionText(all).length).toBeLessThanOrEqual(1000)
  expect(auditionText(auditionLines(MOOD_IDS, () => ({ script: 'ا'.repeat(300), stability: 0.5 }))).length).toBeLessThanOrEqual(1000)
})

it('a recording is cut at its pauses and nothing is lost', () => {
  const sound = concat([tone(1), silence(0.4), tone(2), silence(0.05), tone(1), silence(0.3), tone(1)])
  const pieces = atPauses(sound)
  expect(pieces.map((piece) => Math.round(seconds(piece)))).toEqual([1, 3, 1])
  expect(concat(pieces)).toEqual(sound)
})

it('pieces go to the line that they say, also when a line has pauses or is missing', () => {
  const lines = auditionLines(['happy', 'sad'], briefOf)
  const [calm, happy, sad] = lines.map(({ script }) => readable(script))
  expect(divide(lines, [calm!.slice(0, 20), calm!.slice(20), happy!, sad!.slice(0, 30), sad!.slice(30)])).toEqual([{ from: 0, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 5 }])
  const missing = divide(lines, [calm!, sad!])
  expect([missing[0], missing[2]]).toEqual([{ from: 0, to: 1 }, { from: 1, to: 2 }])
})

it('the clips of a voice are cut from its audition; what was not said well is left out', async () => {
  const lines = auditionLines(['happy', 'sad'], briefOf)
  const [calm, happy] = lines.map(({ script }) => readable(script))
  const lengths = new Map([[3, calm!], [4, happy!], [5, 'چیز دیگری']])
  const transcribe = async (sound: Samples) => lengths.get(Math.floor(seconds(sound))) ?? ''
  const act = vi.fn()
  const clips = await new StudioCasting({ act } as unknown as VoiceStudio, { prepare: async () => {}, transcribe }).clipsOf('ربات', concat([tone(3), silence(0.5), tone(4), silence(0.5), tone(5)]), lines)
  expect(clips.map(({ mood }) => mood)).toEqual(['neutral', 'happy'])
  expect(act).not.toHaveBeenCalled()
})

it('ElevenLabs is asked for its newest models, for lossless sound, in Persian and close to the voice', async () => {
  const pcm = new Int16Array([0, 32767, -32767]).buffer
  const asked: { url: string; body: Record<string, unknown> }[] = []
  vi.stubGlobal('fetch', async (url: string, { body }: { body: string }) => {
    asked.push({ url, body: JSON.parse(body) })
    return url.includes('design') ? Response.json({ previews: [{ generated_voice_id: 'g', audio_base_64: Buffer.from(pcm).toString('base64') }] }) : new Response(pcm)
  })
  const studio = new ElevenLabsStudio('key')
  expect([...(await studio.design('Female', 'سلام'))[0]!.audio]).toEqual([0, 1, -1])
  expect([...(await studio.act('v', { script: '[happy] سلام', stability: 0.5 }))]).toEqual([0, 1, -1])
  expect(asked.every(({ url }) => url.endsWith('output_format=pcm_24000'))).toBe(true)
  expect(asked[0]!.body).toMatchObject({ model_id: 'eleven_ttv_v4' })
  expect(asked[1]!.body).toMatchObject({ model_id: 'eleven_v4', language_code: 'fa', voice_settings: { stability: 0.5, similarity_boost: 0.85 } })
})

it('words are spelled for the studio as the user corrected them, and heard as they are written', async () => {
  const act = vi.fn(async () => voice(4, 200))
  const text = readable(briefOf('happy').script)
  const casting = new StudioCasting({ act } as unknown as VoiceStudio, { prepare: async () => {}, transcribe: async () => text }, (script) => script.replace('باغچه', '/bɒːɢˈtʃe/'))
  await casting.record('ربات', 'happy', { id: 'v' }, briefOf('happy'))
  expect(act).toHaveBeenCalledTimes(1)
  expect(act).toHaveBeenCalledWith('v', expect.objectContaining({ script: expect.stringContaining('/bɒːɢˈtʃe/') }))
})

it('what is described is only what is wanted, as the maker of the voices advises', () => {
  for (const who of ['راوی', 'ربات', 'مادربزرگ', 'گرگ', 'موش', 'کسی']) {
    const { description } = briefFor(who, 'neutral')
    expect(description).toMatch(/^Native Persian .* Persona: .* Emotion: /)
    expect(description).not.toMatch(/\b(?:no|not|reverb|echo|accent)\b/i)
    expect(description.length).toBeLessThan(500)
  }
})
