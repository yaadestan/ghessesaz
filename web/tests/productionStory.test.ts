import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { watch } from 'vue'
import { StoryProduction } from '@/application/produceStory'
import { RATE } from '@/domain/audio/signal'

/** The speech model and the recogniser, which wait until the test lets them go on. */
const model = vi.hoisted(() => {
  vi.stubGlobal('Audio', class { addEventListener() {} pause() {} })
  return { loaded: Promise.resolve(), spoken: Promise.resolve() }
})

vi.mock('@/ui/services', async (original) => {
  const tone = () => Float32Array.from({ length: 2 * 24_000 }, (_, i) => 0.2 * Math.sin(i / 20))
  const recognizer = { prepare: async () => {}, transcribe: async () => 'سلام', words: async () => [] }
  const performer = { prepare: () => model.loaded, wordsOf: () => 'سلام', perform: async () => (await model.spoken, tone()) }
  const { StoryProduction } = await import('@/application/produceStory')
  return {
    ...(await original<object>()),
    recognizer: () => recognizer,
    clipPerformer: () => performer,
    productionWith: () => new StoryProduction(performer as never, recognizer),
  }
})

const { repository } = await import('@/ui/services')
const { useProduction } = await import('@/ui/stores/production')
const { useStory } = await import('@/ui/stores/story')

const gate = () => {
  let open!: () => void
  return { wait: new Promise<void>((resolve) => (open = resolve)), open }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeAll(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) })
})
beforeEach(() => setActivePinia(createPinia()))

async function written(script: string) {
  const story = useStory()
  await story.begin(script)
  await story.change({ samples: story.characters.map((character) => ({ id: `${story.project.id}${character}`, character, mood: 'neutral' as const, source: 'bundled' as const, audio: new Float32Array(RATE) })) })
  return story.project.id
}
const saved = async (id: string) => Object.keys((await repository.load(id))!.takes)

describe('lines that are being made', () => {
  for (const [when, waited] of [['while the model loads', 'loaded'], ['while a line is spoken', 'spoken']] as const) {
    it(`stay in their story when another one is opened ${when}`, async () => {
      const first = await written('راوی: سلام.\nگرگ: سلام.')
      const story = useStory()
      const production = useProduction()
      const wanted = story.segments.map(({ id }) => id)
      const held = gate()
      model[waited] = held.wait
      const made = production.makeStory()
      await settle()
      const second = await written('موش: یک قصهٔ دیگر.')
      held.open()
      await made
      model[waited] = Promise.resolve()

      expect(story.project.id).toBe(second)
      expect(story.project.takes).toEqual({})
      expect(await saved(second)).toEqual([])
      expect((await saved(first)).sort()).toEqual([...wanted].sort())
      await story.open(first)
      expect(StoryProduction.remaining(story.project)).toEqual([])
    })
  }

  it('are used as soon as they are made again, while the rest of the story is still being made', async () => {
    await written('راوی: سلام.\nگرگ: سلام.\nموش: سلام.')
    const story = useStory()
    const production = useProduction()
    const [first, , last] = story.segments
    await production.makeOne(first!)
    const old = story.project.takes[first!.id]!.map(({ seed }) => seed)
    // The last line waits, so the run cannot end by itself.
    const held = gate()
    watch(() => production.working, (id) => { if (id === last!.id) model.spoken = held.wait }, { flush: 'sync' })
    const made = production.makeStory()
    await settle()
    const inTime = await Promise.race([production.again(first!).then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 3000))])
    held.open()
    await made
    model.spoken = Promise.resolve()

    expect(old.length).toBeGreaterThan(0)
    expect(inTime).toBe(true)
    expect(story.project.takes[first!.id]!.some(({ seed }) => old.includes(seed))).toBe(false)
  }, 20_000)
})
