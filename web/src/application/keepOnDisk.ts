/**
 * Keeps a copy of every story and of the library in a folder of this computer. Nothing there is lost by what happens here:
 * a story that two places changed becomes two, and removing only hides.
 */
import type { Samples } from '@/domain/audio/signal'
import type { Asset } from '@/domain/library/asset'
import type { Dictionaries } from './dictionary'
import type { AssetStore, DiskShelf, Kept, KeptKind, ProjectRepository } from './ports'
import { newProject, type Project } from './project'
import { renamed, soundNames, soundsApart, soundsBack } from './soundRefs'

interface Link {
  /** The document on disk; missing for an asset, whose id is its own. */
  id?: string
  revision?: string
  /** A change that is not on disk yet. */
  dirty?: boolean
  /** Removed here, not yet told to the disk. */
  removed?: boolean
}
type StoryLink = Link & { id: string; changedAt?: number; copyOf?: string }
type AssetLink = Link & { seen?: string }

/** What this browser knows about the copies. */
export interface Links {
  stories: Record<string, StoryLink>
  assets: Record<string, AssetLink>
}
export interface LinkMemory {
  read(): Links
  write(links: Links): void
}

/** What the folder has and this browser does not. */
export interface Offers {
  folder: string
  /** Stories that are not here, or are here in another state (`newer`). */
  stories: (Kept & { newer: boolean })[]
  removedStories: Kept[]
  assets: Kept[]
  removedAssets: Kept[]
}

export interface Update {
  /** Write what changed here. Without it the folder is only read. */
  push: boolean
  /** The story as it is in memory, if it is the open one. */
  open(id: string): Project | undefined
  dictionaries(): Dictionaries
}

/** Sounds are many and small: a few at a time are several times faster. */
export async function fewAtATime<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const rest = items.values()
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (const item of rest) await work(item)
  }))
}

export class DiskKeeper {
  /** Told of every change here. */
  onChange = () => {}
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly shelf: DiskShelf,
    private readonly memory: LinkMemory,
    private readonly stories: ProjectRepository,
    private readonly assets: AssetStore,
  ) {}

  /** One thing at a time, so that nothing is written twice at once. */
  private next<T>(work: () => Promise<T>): Promise<T> {
    const done = this.queue.then(work, work)
    this.queue = done.catch(() => {})
    return done
  }

  /** Reads what is remembered, changes it and writes it down at once: another tab may do the same. */
  private remember<T>(change: (links: Links) => T): T {
    const links = this.memory.read()
    const result = change(links)
    this.memory.write(links)
    return result
  }

  /** Nothing is noted of what never had a copy: it is written as a whole anyway. */
  private note(kind: keyof Links, id: string, what: Partial<Link>) {
    const known = this.memory.read()[kind][id]
    if (known && Object.entries(what).some(([key, value]) => known[key as keyof Link] !== value)) this.remember((links) => Object.assign(links[kind][id]!, what))
    this.onChange()
  }

  /** The repository and the library, telling of what is done with them. */
  watchStories(store: ProjectRepository): ProjectRepository {
    return {
      list: () => store.list(),
      load: (id) => store.load(id),
      save: async (project) => (await store.save(project), this.note('stories', project.id, { dirty: true })),
      saveTakes: async (project, segment) => (await store.saveTakes(project, segment), this.note('stories', project.id, { dirty: true })),
      remove: async (id) => (await store.remove(id), this.note('stories', id, { removed: true })),
    }
  }
  watchAssets(store: AssetStore): AssetStore {
    return {
      list: () => store.list(),
      sound: (id) => store.sound(id),
      save: async (asset, sound) => (await store.save(asset, sound), this.note('assets', asset.id, sound ? { dirty: true, removed: false } : { removed: false })),
      remove: async (ids) => (await store.remove(ids), ids.forEach((id) => this.note('assets', id, { removed: true }))),
    }
  }

  /** Brings the folder up to date, and tells what it has that is not here. `forked` counts stories that another place had changed too. */
  update(by: Update): Promise<Offers & { forked: number }> {
    return this.next(async () => {
      let forked = 0
      if (by.push) {
        const there = await this.documents()
        await this.tellRemovals(there)
        // What fails does not keep the rest from being written.
        const failed: unknown[] = []
        const known = this.memory.read()
        for (const { id, changedAt } of await this.stories.list()) {
          const link = known.stories[id]
          // An older one is there when the file was damaged: its last version stands in for it.
          if (link && !link.dirty && link.changedAt === changedAt && (there.stories.get(link.id)?.changedAt ?? 0) >= changedAt) continue
          forked += Number(await this.keepStory(id, by).catch((problem: unknown) => (failed.push(problem), false)))
        }
        for (const asset of await this.assets.list()) await this.keepAsset(asset, there.assets.get(asset.id), known.assets[asset.id]).catch((problem: unknown) => failed.push(problem))
        if (failed.length) throw failed[0]
      }
      return { ...(await this.offers()), forked }
    })
  }

  /** Something that is written with a story, like the user's spellings, was changed. */
  touch(story: string) {
    this.note('stories', story, { dirty: true })
  }

  private async documents() {
    const { folder, documents } = await this.shelf.list()
    const of = (kind: KeptKind) => new Map(documents.filter((document) => document.kind === kind).map((document) => [document.id, document]))
    return { folder, stories: of('stories'), assets: of('assets') }
  }

  private async tellRemovals(there: Awaited<ReturnType<DiskKeeper['documents']>>) {
    for (const kind of ['stories', 'assets'] as const) {
      for (const [local, link] of Object.entries(this.memory.read()[kind])) {
        if (!link.removed) continue
        const id = link.id ?? local
        if (there[kind].has(id)) await this.shelf.setRemoved(kind, id, true, link.revision)
        this.remember((links) => delete links[kind][local])
      }
    }
  }

  /** True when the story had to part from the one on disk. */
  private async keepStory(local: string, { open, dictionaries }: Update): Promise<boolean> {
    // Noted before the story is read, so that a change that comes meanwhile is seen.
    const link = this.remember((links) => Object.assign((links.stories[local] ??= { id: local }), { dirty: false }))
    try {
      const project = open(local) ?? (await this.stories.load(local))
      if (!project || (!project.entries.length && !project.source.trim())) return false
      const { title, changedAt } = project
      const { text, sounds } = await this.apart({ ...project, dictionaries: dictionaries() })
      const document = { title, changedAt, sounds, content: text }
      let { id, copyOf } = link
      let result = await this.shelf.put('stories', id, { ...document, base: link.revision, copyOf })
      const fork = !result.done
      if (fork) {
        copyOf = id
        id = crypto.randomUUID()
        result = await this.shelf.put('stories', id, { ...document, copyOf })
      }
      this.remember((links) => Object.assign(links.stories[local]!, { id, copyOf, changedAt, revision: result.revision }))
      return fork
    } catch (problem) {
      this.remember((links) => Object.assign(links.stories[local] ?? {}, { dirty: true }))
      throw problem
    }
  }

  /** Writes an asset that was changed here. One that another place changed is left as it is there, unless it was changed here too. */
  private async keepAsset(asset: Asset, there: Kept | undefined, link: AssetLink | undefined) {
    const seen = JSON.stringify(asset)
    // Unchanged here: also not brought back when it was removed elsewhere.
    if (there && link && !link.dirty && link.seen === seen) return
    if (there && !there.removed && !link) return void this.remember((links) => (links.assets[asset.id] = { seen, revision: there.revision }))
    this.remember((links) => (links.assets[asset.id] = { ...link, dirty: false }))
    try {
      const { text, sounds } = await this.apart({ asset, sound: await this.assets.sound(asset.id) })
      // The one before stays among the earlier versions.
      const { revision } = await this.shelf.put('assets', asset.id, { title: asset.name, changedAt: Date.now(), base: there?.revision, sounds, content: text })
      this.remember((links) => Object.assign(links.assets[asset.id]!, { seen, revision }))
    } catch (problem) {
      this.remember((links) => Object.assign(links.assets[asset.id] ?? {}, { dirty: true }))
      throw problem
    }
  }

  /** The content with its sounds stored beside it. */
  private async apart(content: object) {
    const found: Samples[] = []
    const text = soundsApart(content, (sound) => String(found.push(sound) - 1))
    const sounds = await this.shelf.keepSounds(found)
    return { sounds, text: renamed(text, (index) => sounds[Number(index)]!) }
  }

  private async together<T>(kind: KeptKind, id: string): Promise<T> {
    const text = await this.shelf.read(kind, id)
    const sounds = new Map<string, Samples>()
    await fewAtATime(soundNames(text), async (name) => void sounds.set(name, await this.shelf.sound(name)))
    return soundsBack(text, (name) => sounds.get(name)!) as T
  }

  private async offers(): Promise<Offers> {
    const there = await this.documents()
    const here = await this.stories.list()
    const known = this.memory.read()
    const links = here.flatMap(({ id }) => known.stories[id] ?? [])
    const own = new Set((await this.assets.list()).map(({ id }) => id))
    const newest = (documents: Kept[]) => documents.sort((a, b) => b.changedAt - a.changedAt)
    const stories = newest([...there.stories.values()])
    const assets = newest([...there.assets.values()].filter(({ id }) => !own.has(id)))
    return {
      folder: there.folder,
      stories: stories
        .filter(({ id, revision, removed }) => !removed && !links.some((link) => link.id === id && link.revision === revision))
        .map((document) => ({ ...document, newer: links.some((link) => link.id === document.id) })),
      removedStories: stories.filter(({ removed }) => removed),
      assets: assets.filter(({ removed }) => !removed),
      removedAssets: assets.filter(({ removed }) => removed),
    }
  }

  /** Brings a story into this browser and returns its id here: its own, unless a story here has that. */
  openStory({ id, revision, copyOf, removed }: Kept): Promise<{ id: string; dictionaries: Partial<Dictionaries> }> {
    return this.next(async () => {
      const { dictionaries = {}, ...content } = await this.together<Project & { dictionaries?: Dictionaries }>('stories', id)
      const local = (await this.stories.list()).some((story) => story.id === content.id) ? crypto.randomUUID() : content.id
      const project: Project = { ...newProject(local), ...content, id: local }
      await this.stories.save(project)
      for (const segment of Object.keys(project.takes)) await this.stories.saveTakes(project, segment)
      if (removed) await this.shelf.setRemoved('stories', id, false)
      this.remember((links) => (links.stories[local] = { id, revision, changedAt: project.changedAt, ...(copyOf && { copyOf }) }))
      return { id: local, dictionaries }
    })
  }

  bringAssets(documents: readonly Kept[]): Promise<void> {
    return this.next(async () => {
      for (const { id, revision, removed } of documents) {
        const { asset, sound } = await this.together<{ asset: Asset; sound?: Samples }>('assets', id)
        await this.assets.save(asset, sound)
        if (removed) await this.shelf.setRemoved('assets', id, false)
        this.remember((links) => (links.assets[asset.id] = { seen: JSON.stringify(asset), revision }))
      }
    })
  }

  hide = (document: Kept) => this.next(() => this.shelf.setRemoved(document.kind, document.id, true, document.revision))
  deleteForGood = (document: Kept) => this.next(() => this.shelf.delete(document.kind, document.id))
}
