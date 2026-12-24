import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { DiskKeeper, type Links, type Update } from '@/application/keepOnDisk'
import type { DiskShelf, Kept, KeptKind } from '@/application/ports'
import { newProject, type Project } from '@/application/project'
import { renamed, soundNames, soundsApart } from '@/application/soundRefs'
import type { Samples } from '@/domain/audio/signal'
import type { Asset } from '@/domain/library/asset'
import { IndexedDbAssets } from '@/infrastructure/storage/indexedDbAssets'
import { IndexedDbRepository } from '@/infrastructure/storage/indexedDbRepository'

/** The folder of the engine, in memory, with the engine's rules. */
class Folder implements DiskShelf {
  documents = new Map<string, Kept & { content: string }>()
  sounds = new Map<string, Samples>()
  uploads = 0
  writes = 0
  full = false

  async list() {
    return { folder: 'folder', documents: [...this.documents.values()].map(({ content: _, ...kept }) => kept) }
  }
  async keepSounds(sounds: readonly Samples[]) {
    return sounds.map((sound) => {
      const name = sound.join()
      if (!this.sounds.has(name)) (this.uploads++, this.sounds.set(name, sound.slice()))
      return name
    })
  }
  async sound(name: string) {
    return this.sounds.get(name)!
  }
  async put(kind: KeptKind, id: string, { base, content, title, changedAt, copyOf }: Parameters<DiskShelf['put']>[2]) {
    if (this.full) throw new Error('full')
    const revision = content
    const now = this.documents.get(`${kind}/${id}`)
    if (now && now.revision !== revision && (base !== now.revision || changedAt < now.changedAt)) return { done: false, revision: now.revision }
    this.writes++
    this.documents.set(`${kind}/${id}`, { kind, id, title, changedAt, savedAt: 0, revision, removed: false, copyOf: copyOf ?? null, content })
    return { done: true, revision }
  }
  async read(kind: KeptKind, id: string) {
    return this.documents.get(`${kind}/${id}`)!.content
  }
  async setRemoved(kind: KeptKind, id: string, removed: boolean, base?: string) {
    const now = this.documents.get(`${kind}/${id}`)!
    if (base === undefined || base === now.revision) now.removed = removed
  }
  async delete(kind: KeptKind, id: string) {
    this.documents.delete(`${kind}/${id}`)
  }
}

let folder: Folder
let database = 0
beforeEach(() => (folder = new Folder()))

/** A browser of its own, on the same folder. */
function browser() {
  let links = JSON.stringify({ stories: {}, assets: {} })
  const n = ++database
  const rawStories = new IndexedDbRepository(`stories-${n}`)
  const rawAssets = new IndexedDbAssets(`assets-${n}`)
  const keeper = new DiskKeeper(folder, { read: () => JSON.parse(links) as Links, write: (next) => (links = JSON.stringify(next)) }, rawStories, rawAssets)
  const by: Update = { push: true, open: () => undefined, dictionaries: () => ({ pokka: [{ word: 'تور', use: 'تورِ' }], elevenlabs: [] }) }
  return { keeper, stories: keeper.watchStories(rawStories), assets: keeper.watchAssets(rawAssets), update: () => keeper.update(by), forget: () => (links = JSON.stringify({ stories: {}, assets: {} })) }
}

const sound = (value: number) => new Float32Array([value / 32767, 0])
const story = (id: string, title = 'قصه'): Project => ({ ...newProject(id), title, source: 'راوی: سلام.', changedAt: 1000, cueSounds: { door: sound(1) } })
const take = { seed: 1, voiceId: 'v', audio: sound(2), heard: '', accuracy: 1, hiss: false, pace: 1, traits: { pitchDrift: 0, toneDrift: 0 } }
async function write(at: ReturnType<typeof browser>, project: Project) {
  await at.stories.save(project)
  for (const segment of Object.keys(project.takes)) await at.stories.saveTakes(project, segment)
}
const titles = () => [...folder.documents.values()].map(({ title }) => title).sort()

it('sounds stand beside the content, also what only looks like one stays as it is', () => {
  const text = soundsApart({ a: sound(1), said: '{"$sound":"0"}' }, () => '0')
  expect(soundNames(text)).toEqual(['0'])
  expect(JSON.parse(renamed(text, () => 'x'))).toEqual({ a: { $sound: 'x' }, said: '{"$sound":"0"}' })
})

it('a story and its sounds come to another browser as they were, and only what changed is written', async () => {
  const [first, second] = [browser(), browser()]
  const project = { ...story('s1'), takes: { line: [take] } }
  await write(first, project)
  await first.update()
  await first.update()
  expect([folder.writes, folder.uploads]).toEqual([1, 2])
  await first.stories.saveTakes({ ...project, takes: { line: [take, { ...take, seed: 2, audio: sound(3) }] } }, 'line')
  await first.update()
  expect([folder.writes, folder.uploads]).toEqual([2, 3])

  const [offer] = (await second.update()).stories
  const { id, dictionaries } = await second.keeper.openStory(offer!)
  expect([id, dictionaries.pokka]).toEqual(['s1', [{ word: 'تور', use: 'تورِ' }]])
  expect(await second.stories.load(id)).toEqual(await first.stories.load('s1'))
  expect((await second.update()).stories).toEqual([])
  expect(folder.writes).toBe(2)
})

it('a story that two browsers changed becomes two, and neither is lost', async () => {
  const [first, second] = [browser(), browser()]
  await write(first, story('s1'))
  await first.update()
  await second.keeper.openStory((await second.update()).stories[0]!)
  await write(second, { ...story('s1', 'دومی'), changedAt: 2000 })
  expect((await second.update()).forked).toBe(0)
  await write(first, { ...story('s1', 'اولی'), changedAt: 3000 })
  const found = await first.update()
  expect(found.forked).toBe(1)
  expect(titles()).toEqual(['اولی', 'دومی'])
  expect(found.stories).toMatchObject([{ id: 's1', newer: false, title: 'دومی' }])
  expect((await first.update()).forked).toBe(0)
  // The other one opens beside the story that is here.
  expect((await first.keeper.openStory(found.stories[0]!)).id).not.toBe('s1')
})

it('a browser that forgot what it wrote does not write an older story over a newer one', async () => {
  const first = browser()
  await write(first, story('s1', 'تازه'))
  await first.update()
  first.forget()
  await write(first, { ...story('s1', 'کهنه'), changedAt: 1 })
  await first.update()
  expect(titles()).toEqual(['تازه', 'کهنه'])
})

it('removing in the browser only hides what is on disk, until it is deleted for good', async () => {
  const first = browser()
  await write(first, story('s1'))
  await first.update()
  await first.stories.remove('s1')
  const found = await first.update()
  expect([found.stories, found.removedStories.map(({ id }) => id)]).toEqual([[], ['s1']])
  await first.keeper.openStory(found.removedStories[0]!)
  expect((await first.update()).removedStories).toEqual([])
  await first.stories.remove('s1')
  await first.keeper.deleteForGood((await first.update()).removedStories[0]!)
  expect(folder.documents.size).toBe(0)
})

it('a failure is tried again', async () => {
  const first = browser()
  await write(first, story('s1'))
  folder.full = true
  await expect(first.update()).rejects.toThrow('full')
  folder.full = false
  await first.update()
  expect(folder.documents.size).toBe(1)
})

it('one story that cannot be written does not hold back the others', async () => {
  const first = browser()
  await write(first, story('s1', 'خراب'))
  await write(first, { ...story('s2'), changedAt: 500 })
  const put = folder.put.bind(folder)
  folder.put = async (kind, id, document) => (id === 's1' ? Promise.reject(new Error('too large')) : put(kind, id, document))
  await expect(first.update()).rejects.toThrow('too large')
  expect([...folder.documents.keys()]).toEqual(['stories/s2'])
})

it('nothing is written while the copy is switched off', async () => {
  const first = browser()
  await write(first, story('s1'))
  await first.keeper.update({ push: false, open: () => undefined, dictionaries: () => ({ pokka: [], elevenlabs: [] }) })
  expect(folder.documents.size).toBe(0)
})

const asset: Asset = { id: 'a1', kind: 'voice', name: 'گرگ، آرام', tags: ['گرگ'], seconds: 1, favourite: false, addedAt: 1, mood: 'neutral', actor: { id: 'w', name: 'گرگ', source: 'elevenlabs' } }

it('the library and its characters come to another browser, and removed ones stay away', async () => {
  const [first, second] = [browser(), browser()]
  await first.assets.save(asset, sound(5))
  await first.assets.save({ ...asset, id: 'ready-x', file: 'voices/x.mp3', favourite: true })
  await first.update()
  const found = await second.update()
  await second.keeper.bringAssets(found.assets)
  expect((await second.assets.list()).map(({ id }) => id).sort()).toEqual(['a1', 'ready-x'])
  expect(await second.assets.sound('a1')).toEqual(sound(5))
  expect((await second.update()).assets).toEqual([])

  await second.assets.save({ ...asset, name: 'گرگ پیر' }, undefined)
  await second.update()
  await first.update() // unchanged here: the newer name stays
  expect(folder.documents.get('assets/a1')!.title).toBe('گرگ پیر')

  await second.assets.remove(['a1'])
  expect((await second.update()).removedAssets.map(({ id }) => id)).toEqual(['a1'])
  await first.update() // the first browser still has it, unchanged
  expect(folder.documents.get('assets/a1')!.removed).toBe(true)
})
