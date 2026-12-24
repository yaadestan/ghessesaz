import { describe, expect, it } from 'vitest'
import { actedTake, improvable, samePerson } from '@/application/improveLines'
import { StudioPerformer } from '@/application/performers'
import { EFFORTS, StoryProduction } from '@/application/produceStory'
import { chosenTakes, newProject, outdatedTakes, validTakes, type Project } from '@/application/project'
import type { VoiceStudio } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { directed } from '@/domain/casting/voiceBrief'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { byNeed, costOf, reasonFor, talks, withinBudget, type Heard } from '@/domain/production/improve'
import { segmentsOf } from '@/domain/production/segment'
import { assess, type Take } from '@/domain/production/take'
import { parseScript } from '@/domain/story/scriptParser'
import { voice } from './sounds'

const take = (seed: number, change: Partial<Take> = {}): Take => ({ seed, voiceId: 'c', audio: voice(0.1, 200), heard: '', accuracy: 1, hiss: false, pace: 1, traits: { pitch: 90, pitchDrift: 0, toneDrift: 0 }, ...change })

describe('which lines are worth paying for', () => {
  const heard = (change: Partial<Heard> = {}, chosen = take(1)): Heard => ({ mood: 'neutral', chosen, takes: [chosen], clipPitch: 90, ...change })

  it('are those that stay misread, sound like somebody else, were made again often, or carry much feeling', () => {
    expect(reasonFor(heard({}, take(1, { accuracy: 0.5 })))).toBe('misread')
    expect(reasonFor(heard({ clipPitch: 93 }))).toBe('pitch')
    expect(reasonFor(heard({}, take(12)))).toBe('redone')
    expect(reasonFor(heard({ mood: 'sad' }))).toBe('feeling')
    expect(reasonFor(heard())).toBeUndefined()
  })

  it('are not those that the user recorded or paid for already', () => {
    expect(reasonFor(heard({ mood: 'sad' }, take(1, { by: 'elevenlabs', accuracy: 0.1 })))).toBeUndefined()
    expect(reasonFor({ ...heard({ mood: 'sad' }), takes: [] })).toBeUndefined()
  })

  it('are ticked by need and never beyond the budget', () => {
    const lines = [{ id: 'feeling', cost: 40, reason: 'feeling' as const }, { id: 'long', cost: 90, reason: 'misread' as const }, { id: 'short', cost: 30, reason: 'pitch' as const }]
    expect(byNeed(lines).map(({ id }) => id)).toEqual(['long', 'short', 'feeling'])
    expect(withinBudget(lines, 130).map(({ id }) => id)).toEqual(['long', 'short'])
    expect(withinBudget(lines, 80).map(({ id }) => id)).toEqual(['short', 'feeling'])
    expect(withinBudget(lines, 10)).toEqual([])
    expect(costOf(withinBudget(lines, 1000))).toBe(160)
  })
})

const sample = (source: VoiceSample['source'] = 'recorded'): VoiceSample => ({ id: 'clip', character: 'گرگ', mood: 'neutral', source, audio: voice(4, 100) })
const TEXT = 'من خیلی گرسنه هستم'

function story(change: Partial<Project> = {}): Project {
  let id = 0
  return { ...newProject('p'), entries: parseScript(`گرگ (غمگین): ${TEXT}.`, () => String(++id)), samples: [sample()], ...change }
}
const studio = (spoken: string[]): VoiceStudio => ({ act: async (voiceId: string, { script }: { script: string }) => (spoken.push(`${voiceId}: ${script}`), voice(1.6, 100) as Samples) }) as unknown as VoiceStudio
const recognizer = { prepare: async () => {}, transcribe: async () => TEXT }
const performer = (spoken: string[]) => new StudioPerformer(studio(spoken), () => [])
const judged = async (...args: Parameters<typeof assess>) => assess(...args)

describe('a line that ElevenLabs acts for a Pokka story', () => {
  async function improved() {
    const project = story()
    const segment = segmentsOf(project.entries)[0]!
    const free = assess(segment.text, voice(1.6, 100), TEXT, 1, 'clip')
    project.takes[segment.id] = [free]
    const spoken: string[] = []
    const paid = await actedTake(project, segment, 'their-voice', performer(spoken), recognizer, judged)
    project.takes[segment.id] = [free, paid]
    return { project, segment, free, paid, spoken }
  }

  it('costs the letters that are sent', async () => {
    const project = story()
    const segment = segmentsOf(project.entries)[0]!
    const [row] = improvable(project, [segment], [])
    const { spoken } = await improved()
    expect(spoken).toEqual([`their-voice: ${directed(segment.text, 'sad').script}`])
    expect(row!.cost).toBe(directed(segment.text, 'sad').script.length)
  })

  it('stands beside the free takes, is used only when chosen, and undoing the choice gives back the free one', async () => {
    const { project, segment, free, paid } = await improved()
    expect(paid).toMatchObject({ by: 'elevenlabs', voiceId: 'clip', seed: 2 })
    expect(validTakes(project, segment)).toEqual([free, paid])
    expect(chosenTakes(project).get(segment.id)).toBe(free)
    expect(chosenTakes({ ...project, pins: { [segment.id]: 2 } }).get(segment.id)).toBe(paid)
  })

  it('counts as made, and is not thrown away when the line is made again', async () => {
    const { project, segment, free, paid } = await improved()
    project.takes[segment.id] = [paid]
    expect(StoryProduction.remaining(project)).toEqual([])
    expect(chosenTakes(project).get(segment.id)).toBe(paid)

    project.takes[segment.id] = [free, paid]
    const again = new StoryProduction({ wordsOf: () => TEXT, prepare: async () => {}, perform: async () => voice(1.6, 100) } as never, recognizer)
    await again.run(project, [segment], EFFORTS.quick, { onSegment: () => {}, onTakes: (_, takes) => void (project.takes[segment.id] = takes) }, new AbortController().signal)
    expect(project.takes[segment.id]).toContain(paid)
    expect(outdatedTakes(project, segment, [free, paid], free)).toEqual([free])
  })

  it('copies the clip unless the chosen voice is where the clip came from', () => {
    const hired = { studioVoices: { گرگ: { id: 'v', description: '' } } }
    expect(samePerson(story({ ...hired, samples: [sample('elevenlabs')] }), 'گرگ')).toEqual({ hired: 'v' })
    expect(samePerson(story({ ...hired, samples: [sample('bundled')] }), 'گرگ')).toEqual({ copyOf: sample('bundled') })
    expect(samePerson(story({ samples: [] }), 'گرگ')).toBeUndefined()
  })
})

it('gathers lines that follow each other into talks, and ends one at a line that was not chosen', () => {
  const line = (id: string, cost = 10) => ({ id, cost })
  const ids = (lines: ReturnType<typeof line>[]) => talks(['a', 'b', 'c', 'd', 'e'], lines, ({ id }) => id).map((talk) => talk.map(({ id }) => id))
  expect(ids([line('e'), line('b'), line('a'), line('d')])).toEqual([['a', 'b'], ['d', 'e']])
  expect(ids([line('a', 1500), line('b', 600)])).toEqual([['a'], ['b']])
})
