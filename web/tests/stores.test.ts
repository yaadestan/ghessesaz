import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RATE } from '@/domain/audio/signal'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import type { Project } from '@/application/project'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import type { Asset } from '@/domain/library/asset'
import { useCasting } from '@/ui/stores/casting'
import { useLibrary } from '@/ui/stores/library'
import { useProduction } from '@/ui/stores/production'
import { useStory } from '@/ui/stores/story'
import { useTroupe } from '@/ui/stores/troupe'
import { assetStore, repository, voiceFolder } from '@/ui/services'

/** The stores as the page uses them, with a browser database in memory; only what makes sounds is played. */
const hooks = vi.hoisted(() => {
  vi.stubGlobal('Audio', class { addEventListener() {} pause() {} })
  return { gate: undefined as Promise<void> | undefined, kept: new Map<string, string>(), run: async (..._: [Project, readonly Segment[], { onTakes(segment: Segment, takes: Take[]): unknown }, AbortSignal]) => {} }
})
vi.mock('@/ui/services', async (original) => ({
  ...(await original<object>()),
  stockClip: async () => (await hooks.gate, tone(180)),
  measured: async (_text: string, audio: Float32Array, heard: string, seed: number, voiceId: string) => (await hooks.gate, { seed, voiceId, audio, heard }),
  voiceEar: async () => undefined,
  studioCasting: () => ({ record: async (character: string, mood: string) => (await hooks.gate, { sample: clip(`paid-${mood}`, character, 'elevenlabs'), spares: [] }) }),
  voiceStudio: () => ({ usage: async () => ({ used: 0, limit: 1000 }) }),
  clipPerformer: () => ({ prepare: async () => {} }),
  productionWith: () => ({ run: (project: Project, segments: readonly Segment[], _: unknown, on: { onTakes(segment: Segment, takes: Take[]): unknown }, signal: AbortSignal) => hooks.run(project, segments, on, signal) }),
  recognizer: () => ({ prepare: async () => {}, transcribe: async () => '', words: async () => [] }),
}))
vi.mock('@/ui/ask', () => ({ confirmed: async () => true }))

const tone = (hertz: number) => Float32Array.from({ length: RATE * 4 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * hertz * i) / RATE))
const clip = (id: string, character: string, source: VoiceSample['source'] = 'uploaded'): VoiceSample => ({ id, character, mood: 'neutral', source, audio: tone(200) })
/** What is made waits until the returned function is called. */
function hold() {
  let go!: () => void
  hooks.gate = new Promise((resolve) => (go = resolve))
  return go
}
const write = async (text: string) => {
  const story = useStory()
  await story.begin(text)
  return story.project.id
}

beforeEach(() => {
  hooks.kept.clear()
  hooks.gate = undefined
  hooks.run = async () => {}
  vi.stubGlobal('localStorage', { getItem: (key: string) => hooks.kept.get(key) ?? null, setItem: (key: string, value: string) => hooks.kept.set(key, value), removeItem: (key: string) => hooks.kept.delete(key) })
  vi.stubGlobal('location', { hash: '' })
  vi.stubGlobal('document', { baseURI: 'http://x/' })
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => [] }))
  vi.restoreAllMocks()
  setActivePinia(createPinia())
})

describe('two stories', () => {
  it('the one that was opened last is shown, however long the other one takes', async () => {
    const story = useStory()
    const [a, b] = [await write('راوی: الف است.'), await write('راوی: ب است.')]
    const load = repository.load
    vi.spyOn(repository, 'load').mockImplementation(async (id) => {
      const found = await load(id)
      if (id === a) await new Promise((resolve) => setTimeout(resolve, 20))
      return found
    })
    await Promise.all([story.open(a), story.open(b)])
    expect(story.project.id).toBe(b)
  })

  it('ready voices go to the story they were asked for', async () => {
    const story = useStory()
    const b = await write('راوی: ب است.')
    await story.addSample(clip('mine', 'راوی', 'recorded'))
    const a = await write('راوی: الف است.')
    const go = hold()
    const casting = story.castWithStockVoices()
    await story.open(b)
    go()
    await casting
    expect(story.project.samples.map(({ id }) => id)).toEqual(['mine'])
    await story.open(a)
    expect(story.project.samples.map(({ source }) => source)).toEqual(['bundled'])
  })

  it('a line that the user said stays in its story, and is chosen there', async () => {
    const story = useStory()
    const a = await write('راوی: الف است.')
    const segment = story.segments[0]!
    const b = await write('راوی: ب است.')
    await story.open(a)
    const go = hold()
    const adding = story.addOwnTake(segment, tone(150))
    await story.open(b)
    go()
    await adding
    expect([story.project.takes, story.project.pins]).toEqual([{}, {}])
    await story.open(a)
    expect(story.project.pins[segment.id]).toBe(story.project.takes[segment.id]![0]!.seed)
    expect((await repository.load(a))!.takes[segment.id]).toHaveLength(1)
  })

  it('a paid clip goes to the character it was made for', async () => {
    const story = useStory()
    const b = await write('راوی: ب است.')
    const a = await write('راوی: الف است.')
    await story.setStudioVoice('راوی', { id: 'voice', description: '' })
    const go = hold()
    const recording = useCasting().recordMood('راوی', 'neutral')
    await new Promise((resolve) => setTimeout(resolve, 20))
    await story.open(b)
    go()
    await recording
    expect(story.project.samples).toEqual([])
    await story.open(a)
    expect(story.project.samples.map(({ id }) => id)).toEqual(['paid-neutral'])
  })

  it('what is made meanwhile is not lost when the story is opened again', async () => {
    const story = useStory()
    const a = await write('راوی: الف است.')
    const { project } = story
    const b = await write('راوی: ب است.')
    await story.open(a)
    await story.retitle('نام تازه')
    await story.open(b)
    await story.setSettled(clip('x', 'راوی'), tone(100), project)
    expect((await repository.load(a))!.title).toBe('نام تازه')
  })

  it('each has its own description of a character', async () => {
    const casting = useCasting()
    await write('گرگ: سلام.')
    casting.describeAs('گرگ', 'an old wolf')
    await write('گرگ: سلام.')
    expect(casting.describe('گرگ')).not.toBe('an old wolf')
  })
})

describe('writing down', () => {
  it('opening the open story again while it is being saved keeps the change', async () => {
    const story = useStory()
    const a = await write('راوی: الف است.')
    const save = repository.save
    vi.spyOn(repository, 'save').mockImplementation(async (project) => (await new Promise((resolve) => setTimeout(resolve, 20)), save(project)))
    const saving = story.retitle('نام تازه')
    await story.open(a)
    await saving
    expect(story.project.title).toBe('نام تازه')
  })

  it('a failure is told, loses nothing and is made good later', async () => {
    const story = useStory()
    const [a, b] = [await write('راوی: الف است.'), await write('راوی: ب است.')]
    const full = vi.spyOn(repository, 'save').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await story.retitle('نام تازه')
    expect(story.problem).toContain('جای مرورگر')
    await story.open(a)
    expect(story.project.title).toBe('نام تازه') // it does not leave what is not written
    full.mockRestore()
    await story.open(a)
    expect([story.project.id, story.problem]).toEqual([a, ''])
    expect((await repository.load(b))!.title).toBe('نام تازه')
  })
})

describe('a story of an earlier version', () => {
  const noisy = () => Float32Array.from(tone(180), (value, i) => (i % RATE < RATE / 2 ? 0 : value) + 0.006 * Math.sin(i * i))
  async function earlier(made: boolean) {
    const story = useStory()
    const id = await write('راوی: الف است.')
    await story.addSample({ ...clip('old', 'راوی', 'bundled'), audio: noisy() })
    if (made) await story.setTakes(story.segments[0]!.id, [{ seed: 1, voiceId: 'x', audio: tone(150), heard: '' } as unknown as Take])
    story.project.readyVoices = undefined
    await story.save()
    await write('راوی: ب است.')
    await story.open(id)
    return story
  }
  const voice = () => useStory().project.samples[0]!.id

  it('gets the cleaner ready voices when nothing is made yet', async () => {
    const story = await earlier(false)
    expect([voice() === 'old', story.fresherVoices]).toEqual([false, []])
  })
  it('keeps the voices of what is made until the user wants the new ones', async () => {
    const story = await earlier(true)
    expect([voice(), story.fresherVoices]).toEqual(['old', ['راوی']])
    await story.renewReadyVoices(true)
    expect([voice() === 'old', story.fresherVoices]).toEqual([false, []])
  })
  it('does not ask twice', async () => {
    const story = await earlier(true)
    const { id } = story.project
    await story.keepVoices()
    await write('راوی: ب است.')
    await story.open(id)
    expect([voice(), story.fresherVoices]).toEqual(['old', []])
  })
})

describe('changing the script', () => {
  const take = (seed: number, voiceId: string) => ({ seed, voiceId, audio: tone(150), heard: '' }) as unknown as Take

  it('another name for a character keeps its voice, its takes and its settings, also after going back', async () => {
    const story = useStory()
    await write('گرگ: سلام.')
    const before = story.segments[0]!.id
    await story.setStudioVoice('گرگ', { id: 'paid', description: '' })
    await story.setTakes(before, [take(1, 'paid')])
    await story.pin(before, 1)
    await story.change({ edits: { [before]: { chapter: 'یک', cut: [0.1, 0] } } })
    await story.rename('گرگ', 'روباه')
    const after = story.segments[0]!.id
    const { takes, pins, edits, studioVoices } = story.project
    expect([takes[after]?.length, pins[after], edits[after], studioVoices['روباه']?.id]).toEqual([1, 1, { chapter: 'یک', cut: [0.1, 0] }, 'paid'])
    await story.undo()
    expect([story.characters, story.project.studioVoices['گرگ']?.id, story.project.takes[before]?.length]).toEqual([['گرگ'], 'paid', 1])
  })

  it('a chapter stays when the words after it change, and what was cut off the old sound does not', async () => {
    const story = useStory()
    await write('گرگ: سلام.')
    const { id, lineIds } = story.segments[0]!
    await story.change({ edits: { [id]: { chapter: 'یک', gap: 2, cut: [0.5, 0] } } })
    await story.editEntry(lineIds[0]!, { text: 'سلام خاله.' })
    expect(story.project.edits[story.segments[0]!.id]).toEqual({ chapter: 'یک', gap: 2 })
  })

  it('reading the text again keeps the lines that are the same, and can be undone whole', async () => {
    const story = useStory()
    await write('گرگ: سلام.\nپیرزن: برو.')
    const [first, second] = story.segments
    const source = 'گرگ: سلام.\nپیرزن: بیا تو.'
    await story.analyse(source)
    expect(story.segments[0]!.id).toBe(first!.id)
    expect(story.segments[1]!.id).not.toBe(second!.id)
    await story.undo()
    expect(story.project.source).not.toBe(source)
  })

  it('a title of the user stays when the text is read again', async () => {
    const story = useStory()
    await write('شنل قرمزی\n\nگرگ: سلام.')
    expect(story.project.title).toBe('شنل قرمزی')
    await story.retitle('قصهٔ من')
    await story.analyse('شنل آبی\n\nگرگ: سلام.')
    expect(story.project.title).toBe('قصهٔ من')
  })

  it('a title that an earlier version made is not one of the user', async () => {
    const story = useStory()
    const source = 'راوی: یکی بود، یکی نبود. گرگی بود.'
    await write(source)
    await story.retitle(source.slice(6, 56))
    await story.analyse('شنل آبی\n\nگرگ: سلام.')
    expect(story.project.title).toBe('شنل آبی')
  })
})

describe('making', () => {
  const line = { seed: 1, voiceId: 'x', audio: tone(150), heard: '' } as unknown as Take
  /** Every run waits until the returned function is called, and the stories that were made are written into `made`. */
  function runs() {
    const made: string[] = []
    hooks.run = async (project, segments, { onTakes }, signal) => {
      made.push(project.id)
      await hooks.gate
      for (const segment of segments) if (!signal.aborted) await onTakes(segment, [line])
    }
    return { made, go: hold() }
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20))

  it('takes that could not be written down are written with the next change', async () => {
    const story = useStory()
    const a = await write('راوی: الف است.')
    const { id } = story.segments[0]!
    const full = vi.spyOn(repository, 'saveTakes').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await story.setTakes(id, [line])
    expect(story.problem).toContain('جای مرورگر')
    expect(await story.begin('راوی: ب است.')).toBe(false)
    full.mockRestore()
    await story.save()
    expect(story.problem).toBe('')
    expect((await repository.load(a))!.takes[id]).toHaveLength(1)
  })

  it('a take that is refused goes from its own story, also when another one is open', async () => {
    const story = useStory()
    await write('راوی: الف است.')
    const { project } = story
    const { id } = story.segments[0]!
    await story.setTakes(id, [line, { ...line, seed: 2 }])
    await story.pin(id, 1)
    await write('راوی: ب است.')
    await story.dropTakes(id, [1], project)
    expect(story.project.takes).toEqual({})
    await story.open(project.id)
    expect([story.project.takes[id]!.map(({ seed }) => seed), story.project.pins]).toEqual([[2], {}])
  })

  it('stopping also stops what waits for its turn', async () => {
    const story = useStory()
    const production = useProduction()
    const { made, go } = runs()
    const a = await write('راوی: الف است.')
    const first = production.makeSome(() => story.segments)
    await settled()
    await write('راوی: ب است.')
    const second = production.makeSome(() => story.segments)
    await settled()
    production.stop()
    go()
    await Promise.all([first, second])
    expect(made).toEqual([a])
  })

  it('a story that is deleted is not made any further', async () => {
    const story = useStory()
    const production = useProduction()
    const { go } = runs()
    const a = await write('راوی: الف است.')
    const making = production.makeSome(() => story.segments)
    await settled()
    await write('راوی: ب است.')
    expect(production.elsewhere).toBe('الف است')
    await story.remove(a)
    go()
    await making
    expect([production.done, await repository.load(a)]).toEqual([0, undefined])
  })
})

describe('the library', () => {
  const voice: Asset = { id: 'folder-سارا-neutral-0', name: 'سارا، معمولی', kind: 'voice', mood: 'neutral', seconds: 4, favourite: false, addedAt: 1, tags: [], origin: 'سارا/معمولی.mp3|1|2', actor: { id: 'folder-سارا', name: 'سارا', source: 'uploaded' } }
  const listed = (complete: boolean, ...paths: string[]) => ({ folder: 'f', files: paths.map((path) => ({ path, size: 1, changedAt: 2 })), cards: [], complete })
  const kept = async () => (await assetStore.list()).filter(({ actor }) => actor).map(({ id }) => id)
  beforeEach(async () => {
    await assetStore.remove(await kept())
    await assetStore.save(voice, tone(200))
    vi.spyOn(voiceFolder, 'read').mockRejectedValue(new Error('not read in this test'))
  })

  it('a folder that is empty or not read to its end takes nothing away', async () => {
    vi.spyOn(voiceFolder, 'list').mockResolvedValueOnce(listed(true)).mockResolvedValueOnce(listed(false, 'علی/معمولی.mp3'))
    await useLibrary().refreshFolder()
    await useLibrary().refreshFolder()
    expect(await kept()).toEqual([voice.id])
  })
  it('a voice that was taken out of the folder goes', async () => {
    vi.spyOn(voiceFolder, 'list').mockResolvedValue(listed(true, 'علی/معمولی.mp3'))
    await useLibrary().refreshFolder()
    expect(await kept()).toEqual([])
  })
  it('a voice that the user took out of the library does not come back by itself', async () => {
    const library = useLibrary()
    await library.open()
    await library.remove([voice.id])
    vi.spyOn(voiceFolder, 'list').mockResolvedValue(listed(true, 'سارا/معمولی.mp3'))
    const read = vi.spyOn(voiceFolder, 'read')
    await library.refreshFolder()
    expect(read).not.toHaveBeenCalled()
  })
  it('keeping a character under another name leaves the first one', async () => {
    const [story, troupe] = [useStory(), useTroupe()]
    await write('گرگ: سلام.')
    await story.addSample(clip('one', 'گرگ'))
    await troupe.keep('گرگ', 'بابابزرگ')
    await write('دیو: سلام.')
    await troupe.cast('دیو', troupe.actors.find(({ name }) => name === 'بابابزرگ')!)
    await troupe.keep('دیو', 'دیو')
    expect(troupe.actors.map(({ name }) => name)).toEqual(expect.arrayContaining(['بابابزرگ', 'دیو']))
  })
})
