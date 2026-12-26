import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toRaw } from 'vue'
import type { FoundSound } from '@/application/ports'
import { madeSounds, readyVoices, starterSounds, type StarterSound } from '@/application/starterLibrary'
import { hertz, measureVoice } from '@/domain/audio/acoustics'
import { seconds, type Samples } from '@/domain/audio/signal'
import { guessKind, guessTags, KINDS, tidyTags, type Asset, type Kind } from '@/domain/library/asset'
import type { Part } from '@/domain/library/soundBrief'
import { cardLine, isCardFile, readCard, type VoiceCard } from '@/domain/library/voiceCard'
import { voicesIn, type FolderClip, type FolderVoice, type Placed } from '@/domain/library/voiceFolder'
import { cutReference } from '@/domain/casting/voiceSample'
import { MOODS, type Mood } from '@/domain/story/mood'
import { decode } from '@/infrastructure/audio/codec'
import { packLibrary, unpackLibrary } from '@/infrastructure/storage/backupFile'
import { fa } from '../digits'
import { assetStore, soundAt, voiceFolder } from '../services'
import { stored } from '../stored'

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
const folderId = (place: string, mood: Mood, nth: number) => `folder-${place}-${mood}-${nth}`
const originOf = ({ path, size, changedAt }: { path: string; size: number; changedAt: number }) => `${path}|${size}|${changedAt}`
/** Without its place in the folder of this computer: in a backup it belongs to none. */
const anywhere = ({ origin: _, ...asset }: Asset): Asset => asset
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/')
interface CardText {
  path: string
  text: string
}
/** The card in the folder of a voice, or in the one above when each mood is a folder. */
function cardFor<T>({ gender, clips }: FolderVoice<T>, cards: readonly CardText[]): VoiceCard | undefined {
  const folder = folderOf(clips[0]!.path)
  const text = [folder, folderOf(folder)].map((place) => cards.find(({ path }) => folderOf(path) === place)?.text).find((found) => found !== undefined)
  const card = { ...(gender && { gender }), ...(text !== undefined && readCard(text)) }
  return Object.keys(card).length ? card : undefined
}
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
  /** What was done, when it needs a word. */
  const notice = ref('')
  let opened: Promise<void> | undefined
  /** Voices of the folder that the user took out of the library: they come back only when their file is another one. */
  const dismissed = stored('ghessesaz-dismissed-voices', { origins: [] as string[] })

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

  let working = 0
  /** `quietly`: what the user did not ask for does not wipe away what they were told. */
  async function attempt<T>(what: string, work: () => Promise<T>, quietly = false): Promise<T | undefined> {
    working++
    busy.value = what
    if (!quietly) error.value = ''
    try {
      return await work()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      if (!--working) busy.value = ''
    }
  }

  /** A voice of a folder becomes a character with its moods. The same folder again renews it. */
  async function keepVoice<T>(voice: FolderVoice<T>, cards: readonly CardText[], soundOfFile: (clip: FolderClip<T>) => Promise<Samples | undefined>, originOf: (clip: FolderClip<T>) => string | undefined = () => undefined): Promise<Asset[]> {
    const { place, clips } = voice
    const card = cardFor(voice, cards)
    const name = card?.name ?? voice.name
    const kept: Asset[] = []
    for (const clip of clips) {
      const { mood, nth } = clip
      const id = folderId(place, mood, nth)
      const origin = originOf(clip)
      if (origin && dismissed.value.origins.includes(origin)) continue
      const known = assets.value.find((asset) => asset.id === id)
      const actor = { id: `folder-${place}`, name, source: 'uploaded' as const, ...(card && { card }), ...(nth && { spare: true as const }) }
      const about = { name: `${name}، ${MOODS[mood]}`, tags: tidyTags([name, ...(card ? cardLine(card).split('، ') : [])]), actor }
      if (known && origin && known.origin === origin) {
        if (JSON.stringify(known.actor) !== JSON.stringify(actor)) await edit([id], () => about)
        continue
      }
      const sound = await soundOfFile(clip)
      if (!sound) continue
      kept.push(await keep(cutReference(sound), { id, kind: 'voice', mood, ...about, favourite: known?.favourite ?? false, ...(origin && { origin }) }))
    }
    return kept
  }

  /** Files of the user. A folder of voices becomes characters (see voiceFolder.ts); of the others, the folders they are in become tags. */
  const bring = (files: readonly Placed<File>[], kind?: Kind) =>
    attempt('آوردن فایل‌ها', async () => {
      await open()
      notice.value = ''
      const added: Asset[] = []
      const failed: string[] = []
      const sounds = files.filter(({ file }) => file.type.startsWith('audio/') || EXTENSION.test(file.name))
      let done = 0
      const read = async ({ file }: Placed<File>) => {
        busy.value = `آوردن فایل ${fa(++done)} از ${fa(sounds.length)}`
        const sound = await file.arrayBuffer().then(decode).catch(() => undefined)
        if (!sound) failed.push(file.name)
        return sound
      }
      const { voices, others } = kind && kind !== 'voice' ? { voices: [], others: sounds } : voicesIn(sounds)
      const cards = await Promise.all(files.filter(({ path }) => isCardFile(path)).map(async ({ path, file }) => ({ path, text: await file.text() })))
      for (const voice of voices) added.push(...(await keepVoice(voice, cards, read)))
      for (const placed of others) {
        const folders = placed.path.split('/').slice(1, -1)
        const inFolder = (Object.keys(KINDS) as Kind[]).find((id) => folders.some((folder) => folder === KINDS[id] || folder.toLowerCase().startsWith(id)))
        const sound = await read(placed)
        if (sound) added.push(await keep(sound, { name: placed.file.name.replace(EXTENSION, '').replace(/_/gu, ' '), tags: folders, kind: kind ?? inFolder }))
      }
      if (voices.length) notice.value = `${voices.length > 1 ? `${fa(voices.length)} صدا` : `صدای «${voices[0]!.name}»`} با لحن‌هایش آمد. در کارت هر نقش، «از شخصیت‌های من» را باز کن.`
      if (failed.length) throw new Error(`این فایل‌ها باز نشدند: ${failed.join('، ')}`)
      if (!sounds.length) throw new Error('در این پوشه فایل صدا نبود.')
      return added
    })

  /** What is new or changed in the folder of voices on this computer comes in, and what was taken out of it goes. */
  const readFolder = async () => {
    const { files, cards, complete } = await voiceFolder.list()
    await open()
    const { voices } = voicesIn(files.map((file) => ({ file, path: file.path })))
    for (const voice of voices) {
      busy.value = `خواندن صدای «${voice.name}»`
      await keepVoice(voice, cards, ({ path }) => voiceFolder.read(path).then(decode).catch(() => undefined), ({ file }) => originOf(file))
    }
    // A folder that was moved or could not be read to its end says nothing about what is gone.
    if (!complete || !voices.length) return
    const origins = new Set(files.map(originOf))
    dismissed.value.origins = dismissed.value.origins.filter((origin) => origins.has(origin))
    const there = new Set(voices.flatMap(({ place, clips }) => clips.map(({ mood, nth }) => folderId(place, mood, nth))))
    const gone = assets.value.filter(({ id, origin }) => origin && !there.has(id)).map(({ id }) => id)
    if (gone.length) await drop(gone)
  }
  let reading: Promise<void> | undefined
  const refreshFolder = () => (reading ??= attempt('خواندن پوشهٔ صداها', readFolder, true).finally(() => (reading = undefined)))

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
    const origins = assets.value.flatMap(({ id, origin }) => (origin && ids.includes(id) ? [origin] : []))
    if (origins.length) dismissed.value.origins.push(...origins)
    await drop(ids)
  }
  async function drop(ids: readonly string[]) {
    await assetStore.remove(ids)
    await reload()
  }
  /** Reads the descriptions again, after sounds came or went. */
  function reload() {
    opened = undefined
    return open()
  }

  const isOwn = (asset: Asset) => !asset.file
  const save = async () => packLibrary(await Promise.all(assets.value.filter(({ file, favourite }) => !file || favourite).map(async (asset) => ({ asset: anywhere(asset), sound: await assetStore.sound(asset.id) }))))
  const restore = (file: File) =>
    attempt('آوردن کتابخانه', async () => {
      const found = unpackLibrary(new Uint8Array(await file.arrayBuffer())).map(({ asset, sound }) => ({ asset: anywhere(asset), sound }))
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

  return { assets, wish, busy, error, notice, count: computed(() => assets.value.length), open, reload, attempt, soundOf, keep, archive, bring, refreshFolder, fetchFound, edit, remove, isOwn, save, restore, choose, use }
})

