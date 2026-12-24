import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeSounds, soundsToMake } from '@/application/makeSounds'
import type { SoundRequest } from '@/application/ports'
import { newProject } from '@/application/project'
import { silence } from '@/domain/audio/signal'
import { parseNotes } from '@/domain/story/notes'
import type { Entry } from '@/domain/story/story'
import { EngineSounds } from '@/infrastructure/engine/engineSounds'
import { FalSounds } from '@/infrastructure/studio/falSounds'

const knock = (id: string): Entry => ({ id, kind: 'cue', label: 'در زدن', prompt: 'knocking on a wooden door', seconds: 2 })
const project = {
  ...newProject('p'),
  entries: [knock('a'), knock('b'), { id: 'c', kind: 'cue', label: 'بی‌توصیف', seconds: 1 }, { id: 'd', kind: 'ambience', label: 'جنگل', prompt: 'forest' }] as Entry[],
  notes: parseNotes('% شروع | راه جنگل | 12 | playful santur\n% پایان | خواب | 15 | soft ney', []),
}

describe('sounds that the script describes', () => {
  it('are the scenes, the backgrounds and the music that are not there yet', () => {
    expect(soundsToMake(project).map(({ id, request }) => [id, request.kind, request.seconds, request.loop])).toEqual([
      ['a', 'effect', 2, false],
      ['b', 'effect', 2, false],
      ['d', 'ambience', 20, true],
      ['intro', 'music', 12, false],
      ['outro', 'music', 15, false],
    ])
    expect(soundsToMake({ ...project, intro: { name: '', sound: silence(1), gain: 0 }, cueSounds: { a: silence(1) } }).map(({ id }) => id)).toEqual(['b', 'd', 'outro'])
  })

  it('are made once for the same description', async () => {
    const generate = vi.fn(async (_: SoundRequest) => silence(1))
    const kept: string[] = []
    await makeSounds({ generate }, soundsToMake(project), () => {}, async ({ id }) => void kept.push(id))
    expect(generate).toHaveBeenCalledTimes(4)
    expect(kept).toEqual(['a', 'b', 'd', 'intro', 'outro'])
  })
})

describe('the makers', () => {
  afterEach(() => vi.unstubAllGlobals())
  const request: SoundRequest = { kind: 'effect', prompt: 'pop', seconds: 0.5, loop: false }

  it('fal.ai gets whole seconds, and the sound is cut to what was asked', async () => {
    const calls = vi.fn(async (url: string, _?: RequestInit) => (url.startsWith('data:') ? new Response(new Uint8Array(4)) : Response.json({ audio: { url: 'data:audio/mpeg;base64,AAAA' } })))
    vi.stubGlobal('fetch', calls)
    const sound = await new FalSounds('k', async () => silence(1)).generate(request)
    expect(sound).toHaveLength(12_000)
    const [url, init] = calls.mock.calls[0]!
    expect(url).toBe('https://fal.run/fal-ai/stable-audio-3/small/sfx/text-to-audio')
    expect(init?.headers).toMatchObject({ authorization: 'Key k' })
    expect(JSON.parse(String(init?.body))).toMatchObject({ prompt: 'pop', duration: 1, sync_mode: true })
  })

  it('fal.ai says why it refuses', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ detail: 'No user found for Key ID and Secret' }, { status: 401 }))
    await expect(new FalSounds('k', async () => silence(1)).generate(request)).rejects.toThrow('fal.ai: No user found')
  })

  it('the engine downloads each model once, and an old engine is named', async () => {
    const asked: string[] = []
    const engine = (api: number) => async (url: string, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${url}`)
      return Response.json({ api, state: url.includes('music') && !asked.includes('POST /api/sounds/music/model') ? 'missing' : 'ready', progress: 1 })
    }
    vi.stubGlobal('fetch', engine(3))
    expect(await new EngineSounds().isReady(['effect', 'ambience'])).toBe(true)
    expect(await new EngineSounds().isReady(['effect', 'music'])).toBe(false)
    await new EngineSounds().prepare(['music', 'effect', 'ambience'], () => {})
    expect(asked.filter((one) => one.startsWith('POST'))).toEqual(['POST /api/sounds/music/model'])
    vi.stubGlobal('fetch', engine(2))
    await expect(new EngineSounds().isReady(['effect'])).rejects.toThrow('قدیمی')
  })
})
