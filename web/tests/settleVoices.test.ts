import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { newProject, type Project } from '@/application/project'
import { unsettled, VoiceEar, VoiceSettler } from '@/application/settleVoices'
import type { SpeechModel, VoiceMemory } from '@/application/ports'
import { RATE, type Samples } from '@/domain/audio/signal'
import { SETTLING } from '@/domain/casting/likeness'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import type { Segment } from '@/domain/production/segment'
import type { Mood } from '@/domain/story/mood'
import { IndexedDbVoiceMemory } from '@/infrastructure/storage/indexedDbVoiceMemory'

/** Its first number says who is speaking, as an angle. */
const sound = (who: number): Samples => {
  const samples = new Float32Array(RATE * 2)
  samples[0] = who
  return samples
}
const printed: Samples[] = []
const ear = () => new VoiceEar({ print: async (one) => (printed.push(one), Float32Array.of(Math.cos(one[0]!), Math.sin(one[0]!))) })
const clip = (id: string, mood: Mood, who: number): VoiceSample => ({ id, character: 'راوی', mood, source: 'uploaded', audio: sound(who) })

/** Says each line as somebody a little further from the clip or nearer to it, by the seed. */
function model(drift: readonly number[]) {
  const said = new Map<Samples, string>()
  const speech: SpeechModel = {
    prepare: async () => {},
    encodeVoice: async (audio) => audio as never,
    speak: async ({ text, voice, seed }) => {
      const made = sound((voice as unknown as Samples)[0]! + drift[seed - 1]!)
      said.set(made, text)
      return made
    },
  }
  return { speech, recognizer: { prepare: async () => {}, transcribe: async (one: Samples) => said.get(one)! } }
}
const go = new AbortController().signal
let nth = 0
const memory = (): VoiceMemory => new IndexedDbVoiceMemory(`settled-${nth++}`)

describe('settling a voice', () => {
  it('takes the reading that is most like the clip', async () => {
    const { speech, recognizer } = model([1.4, 1.2, 1, 1.3])
    const found = await new VoiceSettler(speech, recognizer, ear(), memory()).settle(clip('a', 'neutral', 0), undefined, go)
    expect(found![0]).toBeCloseTo(1)
  })
  it('stops at a good one', async () => {
    const { speech, recognizer } = model([0.1, 0, 0, 0])
    expect((await new VoiceSettler(speech, recognizer, ear(), memory()).settle(clip('a', 'neutral', 0), undefined, go))![0]).toBeCloseTo(0.1)
  })
  it('makes a mood the same person as the calm voice, also when its clip is somebody else', async () => {
    const { speech, recognizer } = model([0, 0, 0, 0])
    const calm = { clip: sound(0), settled: sound(0.1) }
    expect((await new VoiceSettler(speech, recognizer, ear(), memory()).settle(clip('b', 'happy', 1.5), calm, go))![0]).toBeCloseTo(0.1)
  })
  it('leaves out what is misread, and stays with the clip when nothing is left', async () => {
    const { speech } = model([0, 0, 0, 0])
    const deaf = { prepare: async () => {}, transcribe: async () => 'چیز دیگری' }
    const own = clip('a', 'neutral', 0)
    expect(await new VoiceSettler(speech, deaf, ear(), memory()).settle(own, undefined, go)).toBe(own.audio)
  })
  it('looks for a voice once, also for another story, and again for another clip', async () => {
    const { speech, recognizer } = model([1.4, 1.2, 1, 1.3])
    let said = 0
    const counted = { ...speech, speak: (...asked: Parameters<SpeechModel['speak']>) => (said++, speech.speak(...asked)) }
    const kept = memory()
    const settle = (id: string, who: number) => new VoiceSettler(counted, recognizer, ear(), kept).settle(clip(id, 'neutral', who), undefined, go)
    const first = await settle('a', 0)
    const before = said
    expect((await settle('b', 0))![0]).toBeCloseTo(first![0]!, 3)
    expect(said).toBe(before)
    await settle('c', 0.5)
    expect(said).toBeGreaterThan(before)
  })
  it('keeps nothing of a search that was stopped, and works without its memory', async () => {
    const { speech, recognizer } = model([0, 0, 0, 0])
    const kept = memory()
    expect(await new VoiceSettler(speech, recognizer, ear(), kept).settle(clip('a', 'neutral', 0), undefined, AbortSignal.abort())).toBeUndefined()
    expect(await kept.find({ sounds: [sound(0)], how: '' })).toBeUndefined()
    const broken: VoiceMemory = { find: () => Promise.reject(new Error('full')), keep: () => Promise.reject(new Error('full')) }
    expect(await new VoiceSettler(speech, recognizer, ear(), broken).settle(clip('a', 'neutral', 0), undefined, go)).toBeDefined()
  })
  it('forgets the oldest when it is full', async () => {
    const small = new IndexedDbVoiceMemory('small', 2)
    for (const how of ['1', '2', '3']) {
      await small.keep({ sounds: [], how }, sound(0.5))
      await new Promise((done) => setTimeout(done, 3))
    }
    expect(await Promise.all(['1', '2', '3'].map(async (how) => Boolean(await small.find({ sounds: [], how }))))).toEqual([false, true, true])
  })
  it('has lines for every mood', () => expect(Object.values(SETTLING).every((lines) => lines.length >= 2)).toBe(true))
})

it('asks for the print of a sound once', async () => {
  const [one, other, listener] = [sound(0), sound(1), ear()]
  printed.length = 0
  await listener.alike(one, other)
  await listener.alike(one, other)
  expect(printed).toEqual([one, other])
})

it('settles the calm clip first, and each clip once', () => {
  const project: Project = { ...newProject('p'), samples: [clip('happy', 'happy', 0), clip('calm', 'neutral', 0)] }
  const line = (mood: Mood) => ({ id: mood, speaker: 'راوی', mood, text: 'سلام' }) as unknown as Segment
  expect(unsettled(project, [line('happy'), line('neutral')]).map(({ id }) => id)).toEqual(['calm', 'happy'])
  expect(unsettled({ ...project, settled: { calm: sound(0) } }, [line('happy')]).map(({ id }) => id)).toEqual(['happy'])
})
