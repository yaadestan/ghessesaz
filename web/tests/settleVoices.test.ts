import { describe, expect, it } from 'vitest'
import { newProject, type Project } from '@/application/project'
import { unsettled, VoiceEar, VoiceSettler } from '@/application/settleVoices'
import type { SpeechModel } from '@/application/ports'
import { RATE, type Samples } from '@/domain/audio/signal'
import { SETTLING } from '@/domain/casting/likeness'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import type { Segment } from '@/domain/production/segment'
import type { Mood } from '@/domain/story/mood'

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

describe('settling a voice', () => {
  it('takes the reading that is most like the clip', async () => {
    const { speech, recognizer } = model([1.4, 1.2, 1, 1.3])
    const found = await new VoiceSettler(speech, recognizer, ear()).settle(clip('a', 'neutral', 0), undefined, go)
    expect(found![0]).toBeCloseTo(1)
  })
  it('stops at a good one', async () => {
    const { speech, recognizer } = model([0.1, 0, 0, 0])
    expect((await new VoiceSettler(speech, recognizer, ear()).settle(clip('a', 'neutral', 0), undefined, go))![0]).toBeCloseTo(0.1)
  })
  it('makes a mood the same person as the calm voice, also when its clip is somebody else', async () => {
    const { speech, recognizer } = model([0, 0, 0, 0])
    const calm = { clip: sound(0), settled: sound(0.1) }
    expect((await new VoiceSettler(speech, recognizer, ear()).settle(clip('b', 'happy', 1.5), calm, go))![0]).toBeCloseTo(0.1)
  })
  it('leaves out what is misread, and says so when nothing is left', async () => {
    const { speech } = model([0, 0, 0, 0])
    const deaf = { prepare: async () => {}, transcribe: async () => 'چیز دیگری' }
    expect(await new VoiceSettler(speech, deaf, ear()).settle(clip('a', 'neutral', 0), undefined, go)).toBeUndefined()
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
