import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toRaw } from 'vue'
import type { FoundSound } from '@/application/ports'
import { madeSounds, readyVoices, starterSounds, type StarterSound } from '@/application/starterLibrary'
import { hertz, measureVoice } from '@/domain/audio/acoustics'
import { seconds, type Samples } from '@/domain/audio/signal'
import { guessKind, guessTags, KINDS, tidyTags, type Asset, type Kind } from '@/domain/library/asset'
import type { Part } from '@/domain/library/soundBrief'
import { decode } from '@/infrastructure/audio/codec'
import { packLibrary, unpackLibrary } from '@/infrastructure/storage/backupFile'
import { assetStore, soundAt } from '../services'

/** A sound from the library, for a place in a story. */
export interface Chosen {
  asset: Asset
  sound: Samples
}
interface Wish {
  kind: Kind
  /** Where in the story music is wanted. */
  part?: Part
  /** What the place is called, as the first question. */
  query: string
  title: string
  answer(chosen: Chosen | undefined): void
}

const LONGEST = 300 // seconds
const DEEP = 150 // Hz; below it a voice is called deep
const HIGH = 230
const EXTENSION = /\.(?:mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/iu

const voiceTags = (sound: Samples): string[] => {
  const { pitch } = measureVoice(sound)
  if (pitch === undefined) return []
  return hertz(pitch) < DEEP ? ['بم'] : hertz(pitch) > HIGH ? ['زیر'] : []
}

/** The user's own collection of voices, effects, backgrounds and music, for every story. */
export const useLibrary = defineStore('library', () => {
  const assets = shallowRef<Asset[]>([])
  const wish = shallowRef<Wish>()
  const busy = ref('')
  const error = ref('')
  let opened: Promise<void> | undefined

  /** Reads the descriptions once. What the user changed about a sound of the program takes its place. */
  const open = () =>
    (opened ??= (async () => {
      const [own, starter] = await Promise.all([assetStore.list(), fetch(new URL('library/starter.json', document.baseURI)).then((file) => file.json() as Promise<StarterSound[]>).catch(() => [])])
      const known = new Set(own.map(({ id }) => id))
      assets.value = [...own, ...[...readyVoices(), ...starterSounds(starter), ...madeSounds()].filter(({ id }) => !known.has(id))]
    })())

  async function soundOf(asset: Asset): Promise<Samples> {
    const sound = (await assetStore.sound(asset.id)) ?? (asset.file ? await soundAt(asset.file) : undefined)
    if (!sound) throw new Error(`صدای «${asset.name}» پیدا نشد.`)
    return sound
  }

  function put(changed: readonly Asset[]) {
    const byId = new Map(changed.map((asset) => [asset.id, asset]))
    assets.value = [...changed.filter(({ id }) => !assets.value.some((known) => known.id === id)), ...assets.value.map((asset) => byId.get(asset.id) ?? asset)]
  }

  /** Puts a sound into the library; its kind and tags are guessed from its name when nobody says them. */
  async function keep(sound: Samples, by: Partial<Asset> & Pick<Asset, 'name'>, about = ''): Promise<Asset> {
    await open()
    const audio = sound.length > LONGEST * 24_000 ? sound.slice(0, LONGEST * 24_000) : sound
    const kind = by.kind ?? guessKind(`${by.name} ${about}`, seconds(audio))
    const asset: Asset = {
      id: crypto.randomUUID(), seconds: seconds(audio), favourite: false, addedAt: Date.now(), ...by, kind,
      tags: tidyTags([...(by.tags ?? []), ...guessTags(by.name, about), ...(kind === 'voice' ? voiceTags(audio) : [])]),
    }
    await assetStore.save(asset, audio)
    put([asset])
    return asset
  }

  /** Keeps something that was just made. The work goes on when it fails, for example on a full disk, and the library says so. */
  async function archive(...sound: Parameters<typeof keep>) {
    try {
      await keep(...sound)
    } catch (problem) {
      error.value = `«${sound[1].name}» در کتابخانه نگه داشته نشد: ${problem instanceof Error ? problem.message : String(problem)}`
    }
  }

  async function attempt<T>(what: string, work: () => Promise<T>): Promise<T | undefined> {
    busy.value = what
    error.value = ''
    try {
      return await work()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = ''
    }
  }

  /** Files of the user; the folders they are in become tags. */
  const bring = (files: readonly File[], kind?: Kind) =>
    attempt('آوردن فایل‌ها', async () => {
      const added: Asset[] = []
      const failed: string[] = []
      for (const [i, file] of files.entries()) {
        if (!file.type.startsWith('audio/') && !EXTENSION.test(file.name)) continue
        busy.value = `آوردن فایل ${(i + 1).toLocaleString('fa')} از ${files.length.toLocaleString('fa')}`
        const folders = file.webkitRelativePath.split('/').slice(1, -1)
        const inFolder = (Object.keys(KINDS) as Kind[]).find((id) => folders.some((folder) => folder === KINDS[id] || folder.toLowerCase().startsWith(id)))
        const sound = await file.arrayBuffer().then(decode).catch(() => undefined)
        if (sound) added.push(await keep(sound, { name: file.name.replace(EXTENSION, '').replace(/_/gu, ' '), tags: folders, kind: kind ?? inFolder }))
        else failed.push(file.name)
      }
      if (failed.length) throw new Error(`این فایل‌ها باز نشدند: ${failed.join('، ')}`)
      return added
    })

  /** A sound of the internet comes into the library with the name of its maker. The same one comes only once. */
  async function fetchFound(found: FoundSound, kind?: Kind): Promise<Asset | undefined> {
    await open()
    const known = assets.value.find(({ id }) => id === found.id)
    if (known) return known
    return attempt(`دانلود «${found.name}»`, async () => keep(await soundAt(found.file), { id: found.id, name: found.name, kind, credit: found.credit }, found.about))
  }

  async function edit(ids: readonly string[], change: (asset: Asset) => Partial<Asset>) {
    const changed = assets.value.filter(({ id }) => ids.includes(id)).map((asset) => ({ ...asset, ...change(asset) }))
    put(changed)
    await Promise.all(changed.map((asset) => assetStore.save(toRaw(asset))))
  }
  /** Sounds of the program stay, but what the user changed about them is forgotten. */
  async function remove(ids: readonly string[]) {
    await assetStore.remove(ids)
    await reload()
  }
  /** Reads the descriptions again, after sounds came or went. */
  function reload() {
    opened = undefined
    return open()
  }

  const isOwn = (asset: Asset) => !asset.file
  const save = async () => packLibrary(await Promise.all(assets.value.filter(({ file, favourite }) => !file || favourite).map(async (asset) => ({ asset, sound: await assetStore.sound(asset.id) }))))
  const restore = (file: File) =>
    attempt('آوردن کتابخانه', async () => {
      const found = unpackLibrary(new Uint8Array(await file.arrayBuffer()))
      for (const { asset, sound } of found) await assetStore.save(asset, sound)
      put(found.map(({ asset }) => asset))
    })

  /** Lets the user choose a sound for a place. Nothing when they change their mind. */
  const choose = (kind: Kind, title: string, query = '', part?: Part) =>
    new Promise<Chosen | undefined>((resolve) => {
      wish.value?.answer(undefined)
      wish.value = { kind, title, query, part, answer: (chosen) => ((wish.value = undefined), resolve(chosen)) }
    })
  async function use(asset: Asset) {
    const wanted = wish.value
    if (!wanted) return
    const sound = await attempt('آماده کردن صدا', () => soundOf(asset))
    if (!sound) return
    void edit([asset.id], () => ({ usedAt: Date.now() }))
    wanted.answer({ asset, sound })
  }

  return { assets, wish, busy, error, count: computed(() => assets.value.length), open, reload, attempt, soundOf, keep, archive, bring, fetchFound, edit, remove, isOwn, save, restore, choose, use }
})

