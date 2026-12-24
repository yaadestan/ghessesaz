import { defineStore } from 'pinia'
import { computed, isReactive, ref, toRaw } from 'vue'
import { newSample } from '@/application/castVoices'
import { chosenTakes, newProject, type PerformerName, type Project, type ProjectSummary } from '@/application/project'
import type { Samples } from '@/domain/audio/signal'
import { clipsNeeded, uncast } from '@/domain/casting/casting'
import { stockCast, type StockVoice } from '@/domain/casting/stockVoices'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { segmentsOf } from '@/domain/production/segment'
import type { Edit, Music } from '@/domain/production/timeline'
import type { Take } from '@/domain/production/take'
import type { Mood } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { charactersOf, isSpeech, moodsOf, NARRATOR, renameCharacter, type Entry } from '@/domain/story/story'
import { misreadWords, respell } from '@/domain/text/lexicon'
import { decode } from '@/infrastructure/audio/codec'
import { repository } from '../services'

/** A copy without Vue's proxies, which the browser's database cannot store. Sounds are shared, not copied. */
function plain<T>(value: T): T {
  const raw = isReactive(value) ? toRaw(value) : value
  if (Array.isArray(raw)) return raw.map(plain) as T
  if (raw && Object.getPrototypeOf(raw) === Object.prototype) {
    return Object.fromEntries(Object.entries(raw).map(([key, item]) => [key, plain(item)])) as T
  }
  return raw
}

const newId = () => crypto.randomUUID()
const titleOf = (source: string) => source.split('\n').map((line) => line.replace(/^[#\s`]+/u, '').replace(/^راوی\s*:\s*/u, '').trim()).find(Boolean)?.slice(0, 50) ?? 'قصهٔ بی‌نام'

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

  async function save() {
    project.value.changedAt = Date.now()
    await repository.save(plain(project.value))
    shelf.value = await repository.list()
  }

  async function open(id: string) {
    const found = await repository.load(id)
    if (found) project.value = found
  }

  async function openLatest() {
    shelf.value = await repository.list()
    if (shelf.value[0]) await open(shelf.value[0].id)
  }

  function start() {
    project.value = newProject(newId())
  }

  async function remove(id: string) {
    await repository.remove(id)
    shelf.value = await repository.list()
    if (project.value.id === id) start()
  }

  /** Reads the text again. Clips stay with the characters of the same name. */
  async function analyse(source: string) {
    project.value.source = source
    project.value.title = titleOf(source)
    project.value.entries = parseScript(source, newId)
    if (silentCharacters.value.includes(NARRATOR)) await giveStockVoice(NARRATOR, 'narrator')
    await save()
  }

  const editEntry = <T extends Entry>(id: string, change: Partial<T>) => {
    const at = project.value.entries.findIndex((entry) => entry.id === id)
    if (at >= 0) project.value.entries[at] = { ...project.value.entries[at]!, ...change } as Entry
    return save()
  }

  const removeEntry = (id: string) => {
    project.value.entries = project.value.entries.filter((entry) => entry.id !== id)
    return save()
  }

  const rename = (from: string, to: string) => {
    project.value.entries = renameCharacter(project.value.entries, from, to)
    project.value.samples = project.value.samples.map((sample) => (sample.character === from ? { ...sample, character: to } : sample))
    const { [from]: voice, ...others } = project.value.studioVoices
    if (voice) project.value.studioVoices = { ...others, [to]: voice }
    return save()
  }

  const fixMisread = () => {
    project.value.entries = project.value.entries.map((entry) => (isSpeech(entry) ? { ...entry, text: respell(entry.text) } : entry))
    return save()
  }

  /** A new clip takes the place of the character's earlier one for the same mood. */
  function addSample(sample: VoiceSample) {
    project.value.samples = [...project.value.samples.filter((s) => s.character !== sample.character || s.mood !== sample.mood), sample]
    return save()
  }

  /** A ready voice of the program, as the character's calm clip. */
  async function giveStockVoice(character: string, voice: StockVoice) {
    const file = await fetch(new URL(`voices/${voice}.mp3`, document.baseURI))
    if (!file.ok) throw new Error(`HTTP ${file.status}: ${voice}.mp3`)
    await addSample(newSample(character, 'neutral', 'bundled', await decode(await file.arrayBuffer())))
  }

  const castWithStockVoices = async () => {
    const silent = [...silentCharacters.value]
    const cast = stockCast(characters.value)
    for (const character of silent) await giveStockVoice(character, cast.get(character)!)
  }

  const removeSample = (id: string) => {
    project.value.samples = project.value.samples.filter((sample) => sample.id !== id)
    return save()
  }

  const setCueSound = (id: string, sound: Samples) => {
    project.value.cueSounds[id] = sound
    return save()
  }

  async function setTakes(segmentId: string, takes: Take[]) {
    project.value.takes[segmentId] = takes
    await repository.saveTakes(plain(project.value), segmentId)
  }

  const pin = (segmentId: string, seed: number | undefined) => {
    if (seed === undefined) delete project.value.pins[segmentId]
    else project.value.pins[segmentId] = seed
    return save()
  }

  /** Drops the take in use, so that it is not chosen again. */
  async function reject(segmentId: string) {
    const refused = chosen.value.get(segmentId)
    delete project.value.pins[segmentId]
    if (refused) await setTakes(segmentId, (project.value.takes[segmentId] ?? []).filter((take) => take.seed !== refused.seed))
    await save()
  }

  const setMood = (lineIds: readonly string[], mood: Mood) => {
    project.value.entries = project.value.entries.map((entry) => (isSpeech(entry) && lineIds.includes(entry.id) ? { ...entry, mood } : entry))
    return save()
  }

  /** From now on the voice gets `use` wherever the text has `word`. */
  const pronounce = (word: string, use: string) => {
    project.value.pronunciations = [...project.value.pronunciations.filter((known) => known.word !== word), { word, use }]
    return save()
  }

  const wish = (segmentId: string, text: string) => {
    project.value.wishes[segmentId] = text
    return save()
  }

  const edit = (id: string, change: Edit) => {
    project.value.edits = { ...project.value.edits, [id]: { ...project.value.edits[id], ...change } }
    return save()
  }

  const setMusic = (music: Music | undefined) => {
    project.value.music = music
    return save()
  }

  const performBy = (performer: PerformerName) => {
    project.value.performer = performer
    return save()
  }

  const moodsNeeded = (character: string): Mood[] => clipsNeeded(moodsOf(project.value.entries, character))

  return {
    project, shelf, characters, segments, guesses, misread, silentCharacters, chosen,
    save, open, openLatest, start, remove, analyse, editEntry, removeEntry, rename, fixMisread,
    addSample, giveStockVoice, castWithStockVoices, removeSample, setCueSound, setTakes, pin, reject, setMood, pronounce, wish, edit, setMusic, performBy, moodsNeeded,
  }
})
