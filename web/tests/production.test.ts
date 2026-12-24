import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { chosenTakes, mixProject, newProject, type Project } from '@/application/project'
import { EFFORTS, StoryProduction } from '@/application/produceStory'
import { ClipPerformer, StudioPerformer } from '@/application/performers'
import { StudioCasting } from '@/application/castVoices'
import type { SpeechRequest, VoiceStudio } from '@/application/ports'
import { concat, seconds, type Samples } from '@/domain/audio/signal'
import { sampleFor } from '@/domain/casting/casting'
import { briefFor, readable } from '@/domain/casting/voiceBrief'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { segmentsOf, spokenText } from '@/domain/production/segment'
import { chooseTakes } from '@/domain/production/selection'
import { assess, isSound, type Take } from '@/domain/production/take'
import { parseScript } from '@/domain/story/scriptParser'
import { IndexedDbRepository } from '@/infrastructure/storage/indexedDbRepository'
import { hiss, voice } from './sounds'

const sample = (character: string, mood: VoiceSample['mood']): VoiceSample => ({ id: `${character}-${mood}`, character, mood, source: 'recorded', audio: voice(4, 200) })
const take = (seed: number, pitch: number, change: Partial<Take> = {}): Take => ({
  seed,
  voiceId: 's',
  audio: voice(0.1, 200),
  heard: '',
  accuracy: 1,
  hiss: false,
  pace: 1,
  traits: { pitch, pitchDrift: 0, toneDrift: 0 },
  ...change,
})

function project(script: string, samples: VoiceSample[]): Project {
  let id = 0
  return { ...newProject('p'), entries: parseScript(script, () => String(++id)), samples }
}

describe('segments', () => {
  it('keep the consecutive lines of a character together', () => {
    const { entries } = project('گرگ: آی پیرزن!\nگرگ: وایسا.\nگرگ (آرام): برو.\nپیرزن: چشم.\n~ 1\nپیرزن: رفتم.', [])
    expect(segmentsOf(entries).map((s) => s.text)).toEqual(['آی پیرزن! وایسا.', 'برو.', 'چشم.', 'رفتم.'])
  })

  it('give fear hesitation instead of exclamation', () => {
    expect(spokenText('وای! آقا گرگه، نه!', 'afraid')).toBe('وای… آقا گرگه… نه…')
    expect(spokenText('وایسا! 2 تا', 'angry')).toBe('وایسا! دو تا')
  })
})

describe('choosing takes', () => {
  it('prefers one pitch for the whole voice to the best takes one by one', () => {
    const chosen = chooseTakes([
      { segmentId: 'a', takes: [take(1, 90), take(2, 99, { accuracy: 0.99 })] },
      { segmentId: 'b', takes: [take(1, 99.2)] },
      { segmentId: 'c', takes: [take(1, 98.8), take(2, 91)] },
    ])
    expect([...chosen.values()].map((t) => t.seed)).toEqual([2, 1, 1])
  })

  it('never keeps the pitch at the price of a wrong text', () => {
    const chosen = chooseTakes([
      { segmentId: 'a', takes: [take(1, 99, { accuracy: 0.6 }), take(2, 92)] },
      { segmentId: 'b', takes: [take(1, 99)] },
    ])
    expect(chosen.get('a')!.seed).toBe(2)
  })

  it('does not overrule the user', () => {
    expect(chooseTakes([{ segmentId: 'a', takes: [take(1, 99), take(2, 80, { hiss: true })], pinned: 2 }]).get('a')!.seed).toBe(2)
  })
})

it('refuses a take that hisses, drags or says something else', () => {
  const text = 'یکی بود یکی نبود'
  expect(isSound(assess(text, voice(1.4, 200), text, 1, 's'))).toBe(true)
  expect(isSound(assess(text, concat([voice(1.4, 200), hiss(2)]), text, 1, 's'))).toBe(false)
  expect(isSound(assess(text, voice(6, 200), text, 1, 's'))).toBe(false)
  expect(isSound(assess(text, voice(1.4, 200), 'یکی بود', 1, 's'))).toBe(false)
})

it('a mood without a clip borrows the closest one; fear takes the calm one', () => {
  const samples = [sample('پیرزن', 'angry'), sample('پیرزن', 'neutral'), sample('گرگ', 'angry')]
  expect(sampleFor(samples, 'پیرزن', 'afraid')?.mood).toBe('neutral')
  expect(sampleFor(samples, 'گرگ', 'soft')?.mood).toBe('angry')
  expect(sampleFor(samples, 'شیر', 'soft')).toBeUndefined()
})

describe('producing a story', () => {
  const story = () => project('گرگ: آی پیرزن وایسا ببینم کجا می‌ری\nپیرزن: بذار برم خونه‌ی دخترم', [sample('گرگ', 'neutral'), sample('پیرزن', 'neutral')])
  const machine = (faulty: (request: SpeechRequest) => boolean) => {
    let heard = ''
    const speak = vi.fn(async (request: SpeechRequest): Promise<Samples> => {
      heard = faulty(request) ? 'چیز دیگر' : request.text
      return voice(2, 200)
    })
    const encodeVoice = vi.fn(async (clip: Samples) => clip)
    return { speak, encodeVoice, production: new StoryProduction(new ClipPerformer({ prepare: async () => {}, encodeVoice, speak }), { prepare: async () => {}, transcribe: async () => heard }) }
  }
  const run = async (target: Project, production: StoryProduction, signal = new AbortController().signal) =>
    production.run(target, StoryProduction.remaining(target), EFFORTS.careful, { onSegment: () => {}, onTakes: (s, takes) => void (target.takes[s.id] = takes) }, signal)

  it('makes enough sound takes, again when one is wrong, and mixes them', async () => {
    const target = story()
    const { production, speak, encodeVoice } = machine(({ seed }) => seed === 2)
    await run(target, production)
    expect(speak).toHaveBeenCalledTimes(2 * (EFFORTS.careful.wanted + 1))
    expect(encodeVoice).toHaveBeenCalledTimes(2)
    expect([...chosenTakes(target).values()].every((t) => t.seed !== 2)).toBe(true)
    expect(StoryProduction.remaining(target)).toEqual([])
    expect(seconds(mixProject(target))).toBeGreaterThan(3.5)
  })

  it('makes a segment again only when its text, mood or clip changed', async () => {
    const target = story()
    await run(target, machine(() => false).production)
    target.samples[0] = { ...target.samples[0]!, id: 'new clip' }
    expect(StoryProduction.remaining(target).map((s) => s.speaker)).toEqual(['گرگ'])
  })

  it('stops when asked', async () => {
    const target = story()
    const stop = new AbortController()
    const { production, speak } = machine(() => (stop.abort(), false))
    await run(target, production, stop.signal)
    expect(speak).toHaveBeenCalledTimes(1)
    expect(target.takes).toEqual({})
  })

  it('can be acted by a studio without clips, and goes back to the clips without losing takes', async () => {
    const target = story()
    await run(target, machine(() => false).production)
    target.performer = 'elevenlabs'
    target.studioVoices = { گرگ: { id: 'w', description: '' }, پیرزن: { id: 'o', description: '' } }
    expect(StoryProduction.remaining(target)).toHaveLength(2)
    let said = ''
    const act = vi.fn(async (_: string, { script }: { script: string }) => ((said = readable(script)), voice(2, 200)))
    const studio = new StoryProduction(new StudioPerformer({ act } as unknown as VoiceStudio), { prepare: async () => {}, transcribe: async () => said })
    await studio.run(target, StoryProduction.remaining(target), EFFORTS.paid, { onSegment: () => {}, onTakes: (s, takes) => void (target.takes[s.id] = takes) }, new AbortController().signal)
    expect(act.mock.calls.map(([id]) => id)).toEqual(['w', 'o'])
    expect(StoryProduction.remaining(target)).toEqual([])
    expect([...chosenTakes(target).values()].map((t) => t.voiceId)).toEqual(['w', 'o'])
    target.performer = 'pokka'
    expect(StoryProduction.remaining(target)).toEqual([])
  })

  it('is kept in the browser, takes included', async () => {
    const target = story()
    await run(target, machine(() => false).production)
    const repository = new IndexedDbRepository('test')
    await repository.save(target)
    for (const id of Object.keys(target.takes)) await repository.saveTakes(target, id)
    const loaded = (await repository.load('p'))!
    expect(loaded.entries).toEqual(target.entries)
    expect(chosenTakes(loaded).size).toBe(2)
    await repository.remove('p')
    expect(await repository.load('p')).toBeUndefined()
    expect(await repository.list()).toEqual([])
  })
})

it('a studio clip that is misread is recorded once more', async () => {
  const brief = briefFor('گرگ', 'angry')
  const act = vi.fn(async () => voice(4, 200))
  const heard = ['چیز دیگر', readable(brief.script)]
  const casting = new StudioCasting({ act } as unknown as VoiceStudio, { prepare: async () => {}, transcribe: async () => heard.shift()! })
  const clip = await casting.record('گرگ', 'angry', { id: 'v', description: '' }, brief)
  expect(act).toHaveBeenCalledTimes(2)
  expect(clip).toMatchObject({ character: 'گرگ', mood: 'angry', source: 'elevenlabs' })
})
