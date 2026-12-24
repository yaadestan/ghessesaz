import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RATE } from '@/domain/audio/signal'
import { assess } from '@/domain/production/take'
import { catalog, TOOLS } from '@/ui/agent/catalog'
import type { Context } from '@/ui/agent/context'
import { HANDLERS, run } from '@/ui/agent/run'
import { problemsWith } from '@/ui/agent/schema'
import { question } from '@/ui/ask'
import { useStory } from '@/ui/stores/story'

vi.hoisted(() => {
  // The player keeps one audio element from the moment it is imported.
  vi.stubGlobal('Audio', class { addEventListener() {} pause() {} })
})

// The recogniser runs in a worker of the browser.
vi.mock('@/ui/services', async (original) => ({
  ...(await original<object>()),
  recognizer: () => ({ prepare: async () => {}, transcribe: async () => 'وای… کی اونجاست…', words: async () => [] }),
}))

const SCRIPT = `# کدو
راوی: یکی بود یکی نبود.
پیرزن (ترسیده): وای… کی اونجاست…
گرگ (عصبانی): وایسا ببینم!
* در | 2 | a door creaks`

const written: string[] = []
const context: Context = { files: {}, save: async (_, name) => (written.push(name), `C:/exports/${name}`) }
const call = async (tool: string, args: object = {}) => {
  const { ok, result } = await run(tool, args, context)
  return { ok, result: result as any }
}

// Again before each test: a test that stubs something of its own takes all stubs away when it is done.
beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) })
  vi.stubGlobal('location', { hash: '' })
})
beforeEach(() => setActivePinia(createPinia()))

const newStory = async () => {
  const made = await call('story_new', { script: SCRIPT, ready_voices: false })
  expect(made.ok).toBe(true)
  return (await call('story_read')).result
}
const tone = (hz: number) => Float32Array.from({ length: RATE * 2 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / RATE))

describe('the catalog', () => {
  it('has a handler for every tool that the engine does not answer, and no other', () => {
    const paged = TOOLS.filter(({ engine }) => !engine).map(({ name }) => name)
    expect(Object.keys(HANDLERS).sort()).toEqual([...paged, 'studio_status'].sort())
  })

  it('names arguments for files that the tool has, and builds its guide from the program', () => {
    for (const tool of TOOLS) for (const argument of Object.keys(tool.files ?? {})) expect(tool.inputSchema.properties).toHaveProperty(argument)
    const made = catalog('1', (name) => `[knowledge of ${name}]`)
    expect(made.guide.script).toContain('A program reads your answer line by line')
    expect(made.guide.script_elevenlabs).toContain('ACTING TAGS')
    expect(made.guide.pronunciation).toContain('[knowledge of pokka]')
    expect(JSON.stringify(made)).not.toContain('undefined')
  })

  it('says what is wrong with arguments', () => {
    const edit = TOOLS.find(({ name }) => name === 'story_edit')!.inputSchema
    expect(problemsWith({ ops: [{ op: 'set', mood: 'bored', extra: 1 }] }, edit).join()).toMatch(/must be one of.*has no "extra"/u)
    expect(problemsWith({}, edit)).toEqual(['arguments needs "ops"'])
    expect(problemsWith({ ops: [{ op: 'delete', ids: ['a'] }] }, edit)).toEqual([])
  })
})

describe('the tools on a story', () => {
  it('makes a story and reads it with short stable ids', async () => {
    const read = await newStory()
    expect(read.title).toBe('کدو')
    expect(read.characters.map((c: any) => c.name)).toEqual(['راوی', 'پیرزن', 'گرگ'])
    expect(read.entries.map((e: any) => e.kind ?? e.mood)).toEqual(['neutral', 'afraid', 'angry', 'sound'])
    expect(read.entries[0].id).toHaveLength(8)
    expect((await call('story_read', { offset: 1, limit: 2 })).result.next_offset).toBe(3)
  })

  it('changes several things as one step to undo, and nothing when one is wrong', async () => {
    const { entries } = await newStory()
    const wolf = entries[2].id
    const bad = await call('story_edit', { ops: [{ op: 'set', id: wolf, mood: 'خوشحال' }, { op: 'delete', ids: ['nothere123'] }] })
    expect(bad).toMatchObject({ ok: false, result: expect.stringContaining('ops[1]') })
    expect(useStory().project.entries[2]).toMatchObject({ mood: 'angry' })
    const good = await call('story_edit', { ops: [{ op: 'set', id: wolf, mood: 'happy' }, { op: 'insert', after: wolf, script: 'راوی: و رفت.\n~ 2' }, { op: 'rename', from: 'گرگ', to: 'آقا گرگه' }] })
    expect(good.result.new_ids).toHaveLength(2)
    expect(useStory().project.entries).toHaveLength(6)
    expect((await call('history', { action: 'undo' })).result.undone).toBe(1)
    expect(useStory().project.entries).toHaveLength(4)
    expect(useStory().project.entries[2]).toMatchObject({ mood: 'angry', speaker: 'گرگ' })
    await call('history', { action: 'redo' })
    expect(useStory().project.entries[2]).toMatchObject({ mood: 'happy', speaker: 'آقا گرگه' })
  })

  it('checks a script without making anything', async () => {
    const found = await call('script_check', { script: 'گرگ (خسته‌وکوفته): hello!' })
    expect(found.result.ok).toBe(false)
    expect(found.result.problems.length).toBeGreaterThan(0)
  })

  it('refuses to change a story that the agent has not seen', async () => {
    const { entries } = await newStory()
    const story = useStory()
    await story.begin('راوی: قصهٔ دیگر.')
    expect(await call('story_edit', { ops: [{ op: 'delete', ids: [entries[0].id] }] })).toMatchObject({ ok: false, result: expect.stringContaining('another story') })
  })

  it('measures the takes, chooses one, and places them on the timeline', async () => {
    const { entries } = await newStory()
    const story = useStory()
    await story.change({ samples: story.characters.map((character) => ({ id: character, character, mood: 'neutral' as const, source: 'bundled' as const, audio: tone(200) })) })
    for (const segment of story.segments) {
      await story.setTakes(segment.id, [assess(segment.text, tone(200), segment.text, 1, segment.speaker), assess(segment.text, tone(400), 'چیز دیگر', 2, segment.speaker)])
    }
    const report = (await call('quality_report', { all: true })).result
    expect(report).toMatchObject({ pieces: 3, made: 3 })
    expect(report.whole.seconds).toBeGreaterThan(6)
    const id = entries[1].id
    expect((await call('takes', { line_id: id })).result.takes).toHaveLength(2)
    await call('takes', { line_id: id, action: 'choose', seed: 2 })
    expect((await call('quality_report', { line_ids: [id] })).result.lines[0].flags).toContain('misread')
    const before = (await call('timeline_read')).result
    const edited = await call('timeline_edit', { clips: [{ line_id: id, gap_seconds: 3, gain_db: -3, chapter: 'جنگل' }], tracks: [{ track: 'گرگ', muted: true }] })
    expect(edited.result.story_seconds).toBeGreaterThan(before.seconds + 2)
    const after = (await call('timeline_read')).result
    expect(after.clips[1]).toMatchObject({ gap: 3, gain_db: -3, chapter: 'جنگل' })
    expect(after.tracks['گرگ']).toEqual({ muted: true })
    await call('history', { action: 'undo' })
    expect((await call('timeline_read')).result.clips[1].chapter).toBeUndefined()
  })

  it('says what a cast did and did not keep', async () => {
    // The library looks for the sounds of the program beside the page; there are none here.
    vi.stubGlobal('document', { baseURI: 'http://127.0.0.1:9/' })
    await newStory()
    const story = useStory()
    await story.change({ samples: [{ id: 'ready', character: 'گرگ', mood: 'neutral', source: 'bundled', audio: tone(200) }] })
    const kept = await call('cast_set', { character: 'گرگ', keep_as: 'گرگ من' })
    expect(kept.result.note).toContain('Nothing was kept')
    await story.change({ samples: [...story.project.samples, { id: 'own', character: 'گرگ', mood: 'sad', source: 'uploaded', audio: tone(200) }] })
    expect((await call('cast_read', { character: 'گرگ' })).result.characters[0].clips_of_moods_no_line_has).toEqual(['sad'])
    vi.stubGlobal('document', undefined)
  })

  it('never spends credit by itself: the page asks the user', async () => {
    await newStory()
    const story = useStory()
    const { useSettings } = await import('@/ui/stores/settings')
    useSettings().elevenLabsKey = 'sk-secret'
    await story.performBy('elevenlabs')
    const asked = vi.fn(async () => new Response('{}', { status: 401 }))
    vi.stubGlobal('fetch', asked)
    const made = await call('produce')
    expect(made.result.waiting_for_user.detail).toContain('دستیار')
    expect((await call('produce')).ok).toBe(false)
    expect(JSON.stringify([made, await call('settings'), await call('studio_status')])).not.toContain('sk-secret')
    question.value!.answer(undefined)
    const after = await call('progress', { wait_seconds: 2 })
    expect(after.result.user_answered).toBe('declined')
    // Only the question about the credit left went to ElevenLabs; nothing was made.
    expect(asked.mock.calls.every((args) => String((args as unknown[])[0]).includes('/user'))).toBe(true)
    vi.unstubAllGlobals()
  })
})

describe('writing and correcting', () => {
  const FAULTY = `راوی: یکی بود یکی نبود.
~ 1
~ 1
پیرزن (ترسیده): کمک! کمک!
راوی: آهای بچه‌ها، صدای باران را می‌شنوید؟
گرگ: سلام.`

  it('gives the brief that the program itself gives to a writer', async () => {
    const brief = (await call('script_brief', { idea: 'گردوی گرد', age: 'small', minutes: 4, sounds: 'rich' })).result.brief
    expect(brief).toContain('گردوی گرد')
    expect(brief).toContain('children of 3 to 5')
  })

  it('finds each fault at its line and takes the proposed corrections as one step', async () => {
    const draft = (await call('script_check', { script: FAULTY })).result
    expect(draft.ok).toBe(false)
    expect(draft.findings.map((f: any) => f.kind)).toEqual(expect.arrayContaining(['shout', 'pronunciation', 'silence_needless', 'sound_missing', 'silence_missing']))
    expect(draft.judge_yourself.length).toBeGreaterThan(5)

    const made = await call('story_new', { script: FAULTY, ready_voices: false })
    expect(made.result.found).toBeGreaterThan(3)
    const story = useStory()
    const { findings } = (await call('script_check')).result
    const fixes = ['shout', 'pronunciation', 'silence_needless'].map((kind) => findings.find((f: any) => f.kind === kind).fix)
    const before = story.project.entries.length
    const done = (await call('story_edit', { ops: fixes })).result
    expect(done.changed.map((c: any) => c.after.text)).toEqual(['کمک… کمک…', 'آی بچه‌ها، صدای باران را می‌شنوید؟'])
    expect(done.removed).toHaveLength(1)
    await call('history', { action: 'undo' })
    expect(story.project.entries).toHaveLength(before)
    expect(story.project.entries.some((e) => e.kind === 'speech' && e.text === 'کمک! کمک!')).toBe(true)
  })

  it('refuses a stale correction and says which lines have to be made again', async () => {
    const { entries } = await newStory()
    const story = useStory()
    await story.change({ samples: story.characters.map((character) => ({ id: character, character, mood: 'neutral' as const, source: 'bundled' as const, audio: tone(200) })) })
    for (const segment of story.segments) await story.setTakes(segment.id, [assess(segment.text, tone(200), segment.text, 1, segment.speaker)])
    const stale = await call('story_edit', { ops: [{ op: 'set', id: entries[0].id, expect: 'چیز دیگری', text: 'تازه.' }] })
    expect(stale).toMatchObject({ ok: false, result: expect.stringContaining('no longer what you read') })
    const done = (await call('story_edit', { ops: [{ op: 'set', id: entries[0].id, expect: entries[0].text, text: 'تازه بود.' }] })).result
    expect(done.make_again).toEqual([entries[0].id])
    expect(done.pieces_without_sound).toBe(1)
  })
})

describe('sounds made elsewhere', () => {
  const decoded = () => vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() {
      const audio = tone(200)
      return { numberOfChannels: 1, length: audio.length, getChannelData: () => audio }
    }
  })
  const brought: Context = { ...context, files: { source: { name: 'take.mp3', bytes: async () => new ArrayBuffer(4) } } }
  const bring = async (args: object) => {
    const { ok, result } = await run('add_sound', { source: 'https://example.com/take.mp3', ...args }, brought)
    return { ok, result: result as any }
  }

  it('says what to order, as the program would send it', async () => {
    const { entries } = await newStory()
    const clip = (await call('sound_order', { for: 'clip', character: 'گرگ', mood: 'angry' })).result
    expect(clip).toMatchObject({ model_id: 'eleven_v4', language_code: 'fa', voice_settings: { similarity_boost: 0.85 }, then: { tool: 'add_sound', use: 'clip' } })
    expect(clip.text).toContain('[furious]')
    expect(clip.estimated_credits).toBe(clip.text.length)
    expect((await call('sound_order', { for: 'line', line_id: entries[1].id })).result.text).toMatch(/^\[scared\] \[nervous\] /u)
    expect((await call('sound_order', { for: 'sound', target: entries[3].id })).result).toMatchObject({ prompt: 'a door creaks', seconds: 2 })
  })

  it('takes it in as a clip, a take and a sound', async () => {
    const { entries } = await newStory()
    decoded()
    // The library looks for the sounds of the program beside the page; there are none here.
    vi.stubGlobal('document', { baseURI: 'http://127.0.0.1:9/' })
    const story = useStory()
    const clip = await bring({ use: 'clip', character: 'پیرزن', mood: 'afraid' })
    expect(clip).toMatchObject({ ok: true, result: { clip: { mood: 'afraid' } } })
    expect(story.project.samples.find((s) => s.mood === 'afraid')).toMatchObject({ source: 'elevenlabs', character: 'پیرزن' })
    const take = await bring({ use: 'take', line_id: entries[1].id })
    expect(take.result.take).toMatchObject({ seed: 1, in_use: true })
    expect(story.chosen.size).toBe(1)
    expect((await bring({ use: 'sound', target: entries[3].id })).ok).toBe(true)
    expect(Object.keys(story.project.cueSounds)).toHaveLength(1)
    expect((await bring({ use: 'take' })).ok).toBe(false)
    vi.stubGlobal('document', undefined)
    vi.unstubAllGlobals()
  })
})
