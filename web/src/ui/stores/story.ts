import { defineStore } from 'pinia'
import { computed, isReactive, markRaw, ref, shallowRef, toRaw } from 'vue'
import { newSample } from '@/application/castVoices'
import { renamedSegments, settingsFor } from '@/application/keepSettings'
import { chosenTakes, newProject, READY_VOICES, soundOfTake, summaryOf, type Project, type ProjectSummary, type StudioVoice } from '@/application/project'
import { sameSound, type Samples } from '@/domain/audio/signal'
import { uncast } from '@/domain/casting/casting'
import { genderHeard, guessGender, type Gender } from '@/domain/casting/gender'
import { isNoisyReadyVoice, stockCast, type StockVoice } from '@/domain/casting/stockVoices'
import { briefFor } from '@/domain/casting/voiceBrief'
import { cutReference, type VoiceSample } from '@/domain/casting/voiceSample'
import type { Credit } from '@/domain/library/asset'
import { segmentsOf, type Segment } from '@/domain/production/segment'
import type { Music, Score } from '@/domain/production/timeline'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import { plainText, type PerformerName } from '@/domain/story/delivery'
import type { Mood } from '@/domain/story/mood'
import { parseNotes } from '@/domain/story/notes'
import { parseScript, titleOf } from '@/domain/story/scriptParser'
import * as script from '@/domain/story/script'
import { charactersOf, isSpeech, moodsOf, NARRATOR, renameCharacter, type Entry, type Speech } from '@/domain/story/story'
import { normalizeCharacters } from '@/domain/text/persian'
import { misreadWords, respell, timesIn } from '@/domain/text/lexicon'
import { measured, repository, stockClip } from '../services'

/** A copy without Vue's proxies, which the browser's database cannot store. Sounds are shared, not copied. */
function plain<T>(value: T): T {
  const raw = isReactive(value) ? toRaw(value) : value
  if (Array.isArray(raw)) return raw.map(plain) as T
  if (raw && Object.getPrototypeOf(raw) === Object.prototype) {
    return Object.fromEntries(Object.entries(raw).map(([key, item]) => [key, plain(item)])) as T
  }
  return raw
}

/** What can be undone. Takes are not: making them costs time or money, so none is thrown away by going back. */
const UNDOABLE = ['title', 'source', 'entries', 'notes', 'genders', 'samples', 'cueSounds', 'pins', 'wishes', 'edits', 'rests', 'tracks', 'intro', 'music', 'outro', 'credits', 'finish', 'performer'] as const satisfies readonly (keyof Project)[]
type Undoable = Pick<Project, (typeof UNDOABLE)[number]>
const DEPTH = 100

/** Takes are never changed, only replaced. Vue need not watch the inside of thousands of them. */
const still = (takes: readonly Take[]) => takes.map((take) => markRaw(take))

/** What the user can do about a story that could not be written or read. */
const whyNot = (error: unknown) =>
  error instanceof DOMException && error.name === 'QuotaExceededError'
    ? 'جای مرورگر پر شده است: کمی از دیسک را خالی کن یا قصه‌ای را که نمی‌خواهی پاک کن، و «دوباره امتحان کن» را بزن.'
    : 'از این قصه در «خروجی» یک پشتیبان بگیر و بعد صفحه را تازه کن. شاید قصه‌ساز در برگهٔ دیگری تازه‌تر باز شده است.'

const newId = () => crypto.randomUUID()
const LONGEST_TITLE = 200 // letters
const nameFor = (source: string) => titleOf(source) ?? 'قصهٔ بی‌نام'
/** Up to version 0.2.5 the name of a story was the beginning of its first line. */
const earlierNameFor = (source: string) => source.split('\n').map((line) => line.replace(/^[#\s`]+/u, '').replace(/^راوی\s*:\s*/u, '').trim()).find(Boolean)?.slice(0, 50)
/** Nobody chose this title. */
const isAutomatic = (title: string, source: string) => !title || title === nameFor(source) || title === earlierNameFor(source)

export const useStory = defineStore('story', () => {
  const project = ref<Project>(newProject(newId()))
  const shelf = ref<ProjectSummary[]>([])

  const characters = computed(() => charactersOf(project.value.entries))
  const segments = computed(() => segmentsOf(project.value.entries))
  const guesses = computed(() => project.value.entries.filter((entry) => isSpeech(entry) && !entry.certain).length)
  const misread = computed(() => {
    const words = project.value.entries.filter(isSpeech).flatMap((line) => misreadWords(line.text))
    return [...new Map(words.map((found) => [found.word, found])).values()]
  })
  const silentCharacters = computed(() => uncast(project.value.samples, characters.value))
  const chosen = computed(() => chosenTakes(project.value))

  const past = shallowRef<Undoable[]>([])
  const future = shallowRef<Undoable[]>([])
  const saving = ref(false)
  /** Why the last changes are not written down; nothing when they are. */
  const problem = ref('')
  /** Characters of an earlier version's story for whom the program has a cleaner ready voice now. */
  const fresherVoices = ref<string[]>([])
  let writing: Promise<void> | undefined
  let unsaved = false
  /** Takes that are not written down yet, by story and segment. */
  const unwritten = new Map<string, { story: Project; segmentId: string }>()
  const behind = () => unsaved || unwritten.size > 0

  const onShelf = (story: Project) => (shelf.value = [summaryOf(story), ...shelf.value.filter(({ id }) => id !== story.id)])
  function save(): Promise<void> {
    project.value.changedAt = Date.now()
    unsaved = true
    return write()
  }
  async function writeStory() {
    unsaved = false
    const now = plain(project.value)
    try {
      await repository.save(now)
    } catch (error) {
      unsaved = true
      throw error
    }
    onShelf(now)
  }
  async function writeTakes(key: string, takes: { story: Project; segmentId: string }) {
    unwritten.delete(key)
    try {
      await repository.saveTakes(toRaw(takes.story), takes.segmentId)
    } catch (error) {
      if (!unwritten.has(key)) unwritten.set(key, takes)
      throw error
    }
  }
  /** Writes the story down. Changes that come while it is being written go together into the next writing. What could not be written is tried again with the next change. */
  function write(): Promise<void> {
    return (writing ??= (async () => {
      saving.value = true
      try {
        while (behind()) {
          if (unsaved) await writeStory()
          for (const [key, takes] of unwritten) await writeTakes(key, takes)
        }
        problem.value = ''
      } catch (error) {
        problem.value = `آخرین تغییرهای قصه ذخیره نشد. ${whyNot(error)}`
      } finally {
        saving.value = false
        writing = undefined
      }
    })())
  }

  const board = () => Object.fromEntries(UNDOABLE.map((key) => [key, project.value[key]])) as unknown as Undoable
  /** Every change of the user goes through here, so that it can be undone. */
  function change(next: Partial<Undoable>) {
    past.value = [...past.value, board()].slice(-DEPTH)
    future.value = []
    Object.assign(project.value, next.entries && settingsFor(project.value, next.entries), next)
    return save()
  }
  /** A change to the story that something was made for: see `owner`. */
  const changeOf = (made: Project, next: (story: Project) => Partial<Undoable>) =>
    owner(made) === project.value ? change(next(project.value)) : putInto(made, (one) => void Object.assign(one, next(one)))
  /** Several changes as one step to undo; when one of them fails, none is kept. `work` must change the story without waiting. */
  function asOne<T>(work: () => T): T {
    const [earlier, later, start] = [past.value, future.value, board()]
    const rest = () => void (past.value !== earlier && (past.value = [...earlier, start].slice(-DEPTH)))
    try {
      const result = work()
      rest()
      return result
    } catch (problem) {
      Object.assign(project.value, start)
      past.value = earlier
      future.value = later
      void save()
      throw problem
    }
  }
  function travel(from: typeof past, to: typeof past) {
    const target = from.value.at(-1)
    if (!target) return
    from.value = from.value.slice(0, -1)
    to.value = [...to.value, board()]
    Object.assign(project.value, target)
    return save()
  }

  /**
   * The stories that were open. While something is still made for one of them, there is only this one object of it:
   * opening it again must not bring an older one that is written over the newer one later.
   */
  const living = new Map<string, WeakRef<Project>>()
  async function latest(id: string): Promise<Project | undefined> {
    const kept = await repository.load(id)
    const known = living.get(id)?.deref()
    return kept && known && known.changedAt >= kept.changedAt ? known : kept
  }

  let turn = 0
  /** Puts another story on the desk, and tells whether it did: not when the user wanted yet another one meanwhile, and not when that would lose changes. */
  async function switchTo(find: () => Project | undefined | Promise<Project | undefined>): Promise<boolean> {
    const mine = ++turn
    if (behind() || writing) await write()
    const next = await find()
    // What was changed while the other one was read.
    if (behind() || writing) await write()
    if (!next || behind() || mine !== turn) return false
    for (const [id, takes] of Object.entries(next.takes)) next.takes[id] = still(takes)
    project.value = next
    living.set(next.id, new WeakRef(toRaw(next)))
    past.value = future.value = []
    fresherVoices.value = []
    return true
  }

  async function open(id: string) {
    if (await switchTo(() => latest(id))) await renewReadyVoices().catch(() => undefined) // without them the story opens as it was
  }

  /** A story from a backup file, beside those that are here. */
  async function restore(backup: Project) {
    await repository.save(plain(backup))
    for (const id of Object.keys(backup.takes)) await repository.saveTakes(backup, id)
    onShelf(backup)
    await open(backup.id)
  }

  const refresh = async () => void (shelf.value = await repository.list())

  async function openLatest() {
    try {
      await refresh()
      if (shelf.value[0]) await open(shelf.value[0].id)
    } catch (error) {
      problem.value = `قصه‌هایت باز نشدند. ${whyNot(error)}`
    }
  }

  const start = () => switchTo(() => ({ ...newProject(newId()), readyVoices: READY_VOICES }))

  async function remove(id: string) {
    const here = project.value.id === id
    for (const [key, { story }] of unwritten) if (story.id === id) unwritten.delete(key)
    await writing
    if (here) unsaved = false
    await repository.remove(id)
    living.delete(id)
    await refresh()
    if (here) await start()
  }

  /** Reads the text again. Clips stay with the characters of the same name, and lines that are the same keep their takes. */
  async function analyse(source: string) {
    const { title, source: before } = project.value
    const entries = script.recognised(project.value.entries, parseScript(source, newId))
    // A title that the user wrote stays.
    await change({ source, title: isAutomatic(title, before) ? nameFor(source) : title, entries, notes: parseNotes(source, charactersOf(entries)) })
  }

  /** A story of its own from a text; there is nothing before it to go back to. Tells whether it is on the desk: see `switchTo`. */
  async function begin(source: string, withVoices = false): Promise<boolean> {
    if (!(await start())) return false
    await analyse(source)
    if (withVoices) await castWithStockVoices()
    past.value = []
    return true
  }

  const editEntry = <T extends Entry>(id: string, by: Partial<T>) => change({ entries: script.change(project.value.entries, id, by) })
  /** How one word is said in one place of a segment; without a spelling, as everywhere else again. */
  function sayHere(segment: Segment, word: string, nth: number, use?: string) {
    let left = nth
    for (const id of segment.lineIds) {
      const line = project.value.entries.find((entry) => entry.id === id)
      if (!line || !isSpeech(line)) continue
      const times = timesIn(line.text, word)
      if (left < times) return editEntry<Speech>(id, { said: [...(line.said ?? []).filter((spot) => spot.word !== word || spot.nth !== left), ...(use === undefined ? [] : [{ word, nth: left, use }])] })
      left -= times
    }
  }
  const removeEntry = (id: string) => change({ entries: script.without(project.value.entries, id) })
  const moveEntry = (id: string, before: string | undefined) => change({ entries: script.move(project.value.entries, id, before) })
  const shiftEntry = (id: string, by: -1 | 1) => change({ entries: script.shift(project.value.entries, id, by) })

  /** Puts something new after an entry, or at the start, and returns its id. */
  function insert(after: string | undefined, kind: Entry['kind']): string {
    const id = newId()
    const NEW: Record<Entry['kind'], () => Entry> = {
      speech: () => script.reply(project.value.entries, after, id),
      pause: () => ({ kind: 'pause', id, seconds: 1 }),
      cue: () => ({ kind: 'cue', id, label: 'صدای تازه', seconds: 3 }),
      ambience: () => ({ kind: 'ambience', id, label: 'زمینهٔ تازه' }),
    }
    void change({ entries: script.insertAfter(project.value.entries, after, NEW[kind]()) })
    return id
  }

  /** Cuts a line in two where the cursor is, and returns the id of the second half. */
  function split(id: string, at: number): string {
    const second = newId()
    void change({ entries: script.split(project.value.entries, id, at, second) })
    return second
  }

  /** Part of a line in another mood or by someone else; the rest of the line stays as it was. */
  const carve = (id: string, from: number, to: number, by: Partial<Speech>) => change({ entries: script.carve(project.value.entries, id, from, to, by, [newId(), newId()]) })
  /** The words before a place, a silence, and the words after it. */
  function pauseAt(id: string, at: number) {
    const second = newId()
    const halves = script.split(project.value.entries, id, at, second)
    const pause = newId()
    void change({ entries: script.insertAfter(halves, id, { kind: 'pause', id: pause, seconds: 1 }) })
    return pause
  }
  function duplicate(id: string) {
    const entry = project.value.entries.find((known) => known.id === id)
    if (!entry) return
    const copy = { ...entry, id: newId() }
    const sound = project.value.cueSounds[id]
    return change({ entries: script.insertAfter(project.value.entries, id, copy), ...(sound && { cueSounds: { ...project.value.cueSounds, [copy.id]: sound } }) })
  }

  /** With its voice and its takes. Whoever has the new name already keeps what is theirs. */
  const rename = async (from: string, to: string) => {
    const { studioVoices, takes, pins, edits, wishes } = project.value
    // Not a part of undoing, because it is paid for: it stays with the old name too, for whoever goes back.
    if (studioVoices[from]) project.value.studioVoices = { [to]: studioVoices[from], ...studioVoices }
    const same = renamedSegments(project.value.entries, from, to)
    const moved = <T>(all: Record<string, T>) => ({ ...all, ...Object.fromEntries(same.flatMap(([before, after]) => (before.id in all ? [[after.id, all[before.id]!]] : []))) })
    const kept = same.flatMap(([before, after]) => (takes[before.id]?.length ? [setTakes(after.id, takes[before.id]!)] : []))
    const { [from]: track, ...tracks } = project.value.tracks
    const { [from]: note, ...voices } = project.value.notes.voices
    const { [from]: gender, ...genders } = project.value.genders ?? {}
    const speaks = new Set(project.value.samples.flatMap(({ character, mood }) => (character === to ? [mood] : [])))
    await change({
      pins: moved(pins),
      edits: moved(edits),
      wishes: moved(wishes),
      entries: renameCharacter(project.value.entries, from, to),
      ...(note && { notes: { ...project.value.notes, voices: { [to]: note, ...voices } } }),
      samples: project.value.samples.flatMap((sample) => (sample.character !== from ? [sample] : speaks.has(sample.mood) ? [] : [{ ...sample, character: to }])),
      ...(track && { tracks: { [to]: track, ...tracks } }),
      ...(gender && { genders: { [to]: gender, ...genders } }),
    })
    await Promise.all(kept)
  }

  /** Other words in all lines at once. */
  const replaceWords = (from: string, to: string) => change({ entries: project.value.entries.map((entry) => (isSpeech(entry) && entry.text.includes(from) ? { ...entry, text: normalizeCharacters(entry.text.replaceAll(from, to)).trim() || entry.text } : entry)) })
  /** The guesses about who speaks are taken as right. */
  const trustGuesses = () => change({ entries: project.value.entries.map((entry) => (isSpeech(entry) && !entry.certain ? { ...entry, certain: true } : entry)) })
  const fixMisread = () => change({ entries: project.value.entries.map((entry) => (isSpeech(entry) ? { ...entry, text: respell(entry.text) } : entry)) })

  /** Who made the sound at a place; nobody has to be named for the user's own. */
  const credited = ({ credits }: Project, place: string, credit: Credit | undefined): Pick<Project, 'credits'> => {
    const { [place]: _, ...others } = credits
    return { credits: credit ? { ...others, [place]: credit } : others }
  }

  /** A new clip takes the place of the character's earlier one for the same mood. */
  const withSample = (samples: readonly VoiceSample[], sample: VoiceSample) => [...samples.filter((s) => s.character !== sample.character || s.mood !== sample.mood), sample]
  const addSample = (sample: VoiceSample, credit?: Credit, into: Project = project.value) => changeOf(into, (one) => ({ samples: withSample(one.samples, sample), ...credited(one, sample.id, credit) }))

  /** Man or woman: as the user said, else as the script, the name or the story tells. */
  const guessed = computed(() => {
    const story = project.value.entries.map((entry) => (isSpeech(entry) ? entry.text : '')).join('\n')
    return new Map(characters.value.map((name) => [name, guessGender(name, project.value.notes.voices[name]?.description, story)]))
  })
  const genderOf = (character: string): Gender | undefined => project.value.genders?.[character] ?? guessed.value.get(character)
  /** The gender that the calm clip sounds like, when it is not the character's: a woman who speaks for قنبر. */
  function wrongGender(character: string): Gender | undefined {
    const wanted = genderOf(character)
    const clip = project.value.samples.find((sample) => sample.character === character && sample.mood === 'neutral')
    if (!wanted || !clip) return undefined
    const heard = genderHeard(clip.audio, project.value.tracks[character]?.effects?.pitch)
    return heard === wanted ? undefined : heard
  }
  const readyVoiceFor = (character: string) => stockCast(characters.value, genderOf).get(character)!
  /** Another ready voice, of the right gender, in place of all clips of the character. */
  async function castReady(character: string) {
    const { value: made } = project
    await recast(character, [{ sample: await stockSample(character, readyVoiceFor(character)) }], undefined, made)
  }
  /** A ready voice that does not suit changes at once; the user's own clips stay. */
  async function setGender(character: string, gender: Gender) {
    const { value: made } = project
    const genders = { ...made.genders, [character]: gender }
    await change({ genders })
    const clip = project.value.samples.find((sample) => sample.character === character && sample.mood === 'neutral')
    if (clip?.source !== 'bundled' || !wrongGender(character)) return
    const sample = await stockSample(character, readyVoiceFor(character))
    if (owner(made).genders?.[character] === gender) await addSample(sample, undefined, made)
  }

  /** A ready voice of the program, as the character's calm clip. */
  const stockSample = async (character: string, voice: StockVoice) => newSample(character, 'neutral', 'bundled', await stockClip(voice))

  const castWithStockVoices = async () => {
    const { value: into } = project
    const cast = stockCast(characters.value, genderOf)
    const made = await Promise.all(silentCharacters.value.map((character) => stockSample(character, cast.get(character)!)))
    await changeOf(into, ({ samples }) => ({ samples: made.reduce(withSample, samples) }))
  }

  /**
   * The first ready voices had a noise that the speech model copies into every line. Stories that still have them get the clean ones, once.
   * Somebody may already have the voice that the narrator got since then: they get another one.
   * What is already made would have to be made again, so the user is asked first: see `fresherVoices`.
   */
  async function renewReadyVoices(agreed = false) {
    const { id, samples, readyVoices, takes } = project.value
    if (readyVoices === READY_VOICES) return
    const ready = samples.filter(({ source, mood }) => source === 'bundled' && mood === 'neutral')
    const narrated = ready.some(({ character }) => character === NARRATOR) ? cutReference(await stockClip('narrator')) : undefined
    const old = ready.filter(({ character, audio }) => isNoisyReadyVoice(audio) || (character !== NARRATOR && narrated && sameSound(audio, narrated)))
    if (old.length && !agreed && Object.values(takes).some(({ length }) => length)) {
      if (project.value.id === id) fresherVoices.value = old.map(({ character }) => character)
      return
    }
    const fresh = await Promise.all(old.map(({ character }) => stockSample(character, readyVoiceFor(character))))
    if (project.value.id !== id) return
    project.value.readyVoices = READY_VOICES
    fresherVoices.value = []
    if (fresh.length) await change({ samples: fresh.reduce(withSample, project.value.samples) })
  }

  /** The story stays as it sounds. */
  function keepVoices() {
    project.value.readyVoices = READY_VOICES
    fresherVoices.value = []
    return save()
  }

  /** Another voice for a character, in all its moods at once. */
  async function recast(character: string, clips: readonly { sample: VoiceSample; credit?: Credit }[], voice: StudioVoice | undefined, into: Project = project.value) {
    await changeOf(into, (one) => {
      const { [character]: _, ...others } = one.studioVoices
      one.studioVoices = voice ? { ...others, [character]: { ...voice } } : others
      const credits = Object.assign({}, one.credits, ...clips.map(({ sample, credit }) => (credit ? { [sample.id]: credit } : {})))
      return { samples: [...one.samples.filter((sample) => sample.character !== character), ...clips.map(({ sample }) => sample)], credits }
    })
  }

  const removeSample = (id: string) => change({ samples: project.value.samples.filter((sample) => sample.id !== id) })
  const setCueSound = (id: string, sound: Samples, credit?: Credit, into: Project = project.value) => changeOf(into, (one) => ({ cueSounds: { ...one.cueSounds, [id]: sound }, ...credited(one, id, credit) }))
  /** The music that the script describes is not wanted; music that is there stays. */
  const forgetMusicNotes = () => change({ notes: { ...project.value.notes, music: {} } })
  /** Other music starts without what was changed about the one before. */
  const setMusic = (score: Score, music: Music | undefined, credit?: Credit, into: Project = project.value) =>
    changeOf(into, (one) => {
      const { [score]: _, ...edits } = one.edits
      return { [score]: music, edits, ...credited(one, score, credit) }
    })

  /** The story that something was made for, as it is now: the user may have opened another one while it was made. */
  const owner = (made: Project) => (made.id === project.value.id ? project.value : made)
  const removed = (made: Project) => made.id !== project.value.id && !shelf.value.some(({ id }) => id === made.id)

  async function setTakes(segmentId: string, takes: Take[], into: Project = project.value) {
    if (into !== project.value && removed(into)) return
    const target = owner(into)
    target.takes[segmentId] = into.takes[segmentId] = still(takes)
    unwritten.set(`${target.id} ${segmentId}`, { story: target, segmentId })
    await write()
  }
  /** One more, beside those that are there. */
  const addTake = (segmentId: string, take: Take, into: Project = project.value) => setTakes(segmentId, [...(owner(into).takes[segmentId] ?? []), take], into)
  /** Something that was made for a story goes into that one. */
  async function putInto(into: Project, put: (story: Project) => void) {
    if (into !== project.value && removed(into)) return
    const target = owner(into)
    for (const one of new Set([target, into])) put(one)
    if (target === project.value) return save()
    target.changedAt = Date.now()
    await repository.save(plain(target))
    onShelf(target)
  }
  /** A voice of the studio that was made for a story. */
  const setStudioVoice = (character: string, voice: StudioVoice, into: Project = project.value) => putInto(into, (one) => (one.studioVoices[character] = voice))
  /** What the speech model speaks from in place of a clip. What belonged to clips that are gone goes too. */
  const setSettled = (clip: VoiceSample, sound: Samples, into: Project = project.value) =>
    putInto(into, (one) => (one.settled = Object.fromEntries([...Object.entries(one.settled ?? {}).filter(([id]) => one.samples.some((sample) => sample.id === id)), [clip.id, sound]])))

  const unpinned = ({ pins }: Project, segmentId: string) => Object.fromEntries(Object.entries(pins).filter(([id]) => id !== segmentId))
  const pin = (segmentId: string, seed: number | undefined, into: Project = project.value) => changeOf(into, (one) => ({ pins: { ...unpinned(one, segmentId), ...(seed !== undefined && { [segmentId]: seed }) } }))

  /** Several choices at once, undone together. */
  const pinAll = (chosen: Project['pins'], into: Project = project.value) => changeOf(into, ({ pins }) => ({ pins: { ...pins, ...chosen } }))

  /** What the user said themselves, as a take of the line that is used. It is taken as right. */
  async function addOwnTake(segment: Segment, sound: Samples, into: Project = project.value) {
    const text = plainText(segment.text)
    const take = await measured(text, sound, text, 0, OWN_VOICE)
    // Others may have come while this one was measured.
    const seed = Math.max(0, ...(owner(into).takes[segment.id] ?? []).map((known) => known.seed)) + 1
    await addTake(segment.id, { ...take, seed }, into)
    await pin(segment.id, seed, into)
  }

  async function dropTakes(segmentId: string, seeds: readonly number[], into: Project = project.value) {
    const left = (owner(into).takes[segmentId] ?? []).filter((take) => !seeds.includes(take.seed))
    const unpinning = putInto(into, (one) => void (seeds.includes(one.pins[segmentId]!) && (one.pins = unpinned(one, segmentId))))
    await Promise.all([unpinning, setTakes(segmentId, left, into)])
  }
  const dropTake = (segmentId: string, seed: number) => dropTakes(segmentId, [seed])

  /** Drops the take in use, so that it is not chosen again. */
  async function reject(segmentId: string) {
    const refused = chosen.value.get(segmentId)
    if (refused) await dropTake(segmentId, refused.seed)
  }

  const setMood = (lineIds: readonly string[], mood: Mood) => change({ entries: project.value.entries.map((entry) => (isSpeech(entry) && lineIds.includes(entry.id) ? { ...entry, mood } : entry)) })
  /** A take as it is heard in the story. */
  const heard = (segmentId: string, take: Take) => soundOfTake(project.value, segmentId, take)
  const wish = (segmentId: string, text: string) => change({ wishes: { ...project.value.wishes, [segmentId]: text } })
  const performBy = (performer: PerformerName) => change({ performer })
  const retitle = (title: string) => change({ title: title.trim().slice(0, LONGEST_TITLE) || project.value.title })

  const moodsUsed = (character: string): Mood[] => [...new Set<Mood>(['neutral', ...moodsOf(project.value.entries, character)])]

  /** What to say in a clip, and what its voice is like: as the script wants it, else as the program would. */
  const briefOf = (character: string, mood: Mood) => briefFor(character, mood, project.value.notes.voices[character], genderOf(character))

  return {
    project, shelf, saving, problem, fresherVoices, characters, segments, guesses, misread, silentCharacters, chosen,
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    change, changeOf, owner, asOne, stockSample, save, open, openLatest, refresh, restore, remove, retitle, analyse, begin, insert, split, carve, pauseAt, duplicate, editEntry, sayHere, removeEntry, moveEntry, shiftEntry, rename, fixMisread, replaceWords, trustGuesses,
    genderOf, wrongGender, castReady, setGender, addSample, recast, castWithStockVoices, renewReadyVoices, keepVoices, removeSample, setCueSound, setMusic, forgetMusicNotes, setTakes, addTake, setStudioVoice, setSettled, addOwnTake, pin, pinAll, dropTake, dropTakes, reject, setMood, heard, wish, performBy, moodsUsed, briefOf,
  }
})
