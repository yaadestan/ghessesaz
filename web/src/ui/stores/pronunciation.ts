import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { quietest, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { BUILT_IN, dictionaryOf, type Dictionaries } from '@/application/dictionary'
import type { PerformerName } from '@/domain/story/delivery'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { respell, type Replacement, type Spot } from '@/domain/text/lexicon'
import { similarity } from '@/domain/text/persian'
import { fade } from '@/domain/production/timeline'
import { passageOf, type Passage } from '@/domain/text/passage'
import { pokkaText } from '@/domain/text/phonemes'
import type { VoiceLatents } from '@/application/ports'
import { usePlayer } from '../player'
import { recognizer, speechModel, stockClip } from '../services'
import { stored } from '../stored'
import { useSettings } from './settings'

/** What is `playing` while words are tried. */
export const HEARD = 'heard-words'
const SHORT = 4 // words
const REACH = 0.08 // seconds by which the recogniser may be wrong about where a word starts
const KEPT = 20
const TRIES = 3 // readings of a sentence, until the words are heard in it
const CLEAR = 0.8 // likeness of what was heard to what should be

/** Words to be heard where they stand. */
export interface Hearing extends Passage {
  /** The sound of the whole sentence, when it is made already. */
  made?: Samples
  /** Words of the sentence that are said in another way in one place only. */
  said?: readonly Spot[]
}

/** How the voices should say words, in every story. */
export const usePronunciation = defineStore('pronunciation', () => {
  const settings = useSettings()
  const player = usePlayer()
  const own = stored<Dictionaries>('ghessesaz-pronunciations', { pokka: [], elevenlabs: [] })
  const hearing = ref<{ share?: number }>()
  const error = ref('')
  const voices = new Map<string, VoiceLatents>()

  const words = computed(() => ({ pokka: dictionaryOf('pokka', own.value), elevenlabs: dictionaryOf('elevenlabs', own.value) }))
  const spellingOf = (performer: PerformerName, word: string) => words.value[performer].find((known) => known.word === word)?.use

  /** Forgets the user's spelling; a word that the program knows gets that of the program again. */
  const forget = (performer: PerformerName, word: string) => {
    own.value[performer] = own.value[performer].filter((known) => known.word !== word)
  }
  function set(performer: PerformerName, word: string, use: string) {
    forget(performer, word)
    if (BUILT_IN[performer].find((known) => known.word === word)?.use !== use) own.value[performer].push({ word, use })
  }

  /** The spellings that came with a story of somebody else, or of another computer; the user's own stay. */
  const adopt = ({ pokka = [], elevenlabs = [] }: Partial<Dictionaries>) => {
    for (const [performer, words] of [['pokka', pokka], ['elevenlabs', elevenlabs]] as const) for (const { word, use } of words) if (!own.value[performer].some((mine) => mine.word === word)) set(performer, word, use)
  }

  const said = new Map<string, Samples>()
  /** Has Pokka say a text, with spellings that are being tried, in the voice of a character or else the narrator's. */
  async function say(words: string, tried: readonly Replacement[], sample?: VoiceSample, spots: readonly Spot[] = [], seed = 1): Promise<Samples> {
    const known = dictionaryOf('pokka', { ...own.value, pokka: [...own.value.pokka.filter((mine) => !tried.some(({ word }) => word === mine.word)), ...tried] })
    const text = pokkaText(respell(words, known, spots)).replace(/(?<![.!؟…])$/u, '.')
    const id = sample?.id ?? 'narrator'
    const key = `${id}|${seed}|${text}`
    const earlier = said.get(key)
    if (earlier) return earlier
    const model = speechModel(settings.speechPlace)
    await model.prepare((share) => (hearing.value = { share }))
    hearing.value = {}
    const voice = voices.get(id) ?? (await model.encodeVoice(sample?.audio ?? (await stockClip('narrator'))))
    voices.set(id, voice)
    const sound = await model.speak({ text, voice, seed })
    if (said.size >= KEPT) said.delete(said.keys().next().value!)
    said.set(key, sound)
    return sound
  }
  /** Where in a sentence's sound the words are said, from and to in seconds, and how much the sentence is heard as it is written. */
  async function find({ before, words, after }: Passage, sound: Samples) {
    await recognizer().prepare((share) => (hearing.value = { share }))
    hearing.value = {}
    const heard = await recognizer().words(sound)
    const place = passageOf(before, words, after, heard, seconds(sound))
    // The end is looked for a little earlier, so that nothing of the next word is heard.
    return place && { clear: similarity(`${before} ${words} ${after}`, heard.map(({ text }) => text).join(' ')), from: quietest(sound, place[0], REACH), to: quietest(sound, place[1] - REACH / 2, REACH) }
  }
  /** The part in which the words are said; all of it when they are not found. */
  const cut = (sound: Samples, place: Awaited<ReturnType<typeof find>>) => (place ? fade(sound.slice(Math.round(place.from * RATE), Math.round(place.to * RATE)), 0.015) : sound)
  /** Pokka misreads a sentence now and then. So it reads again until the words are heard, and the clearest reading counts. */
  async function readClearly(passage: Passage, read: (seed: number) => Promise<Samples>): Promise<Samples> {
    let best: { clear: number; sound: Samples } | undefined
    for (let seed = 1; seed <= TRIES && (best?.clear ?? 0) < CLEAR; seed++) {
      const sound = await read(seed)
      const place = await find(passage, sound)
      const clear = place?.clear ?? 0
      if (!best || clear > best.clear) best = { clear, sound: cut(sound, place) }
    }
    return best!.sound
  }

  /** Some words as they sound in their sentence. A few words are over before one has listened, so they come a second time slowly. */
  async function hear(passage: Hearing, { tried = [], sample }: { tried?: readonly Replacement[]; sample?: VoiceSample } = {}) {
    if (hearing.value) return
    hearing.value = {}
    error.value = ''
    try {
      const { before, words, after, made, said: spots } = passage
      const text = [before, words, after].join(' ').replace(/\s+/gu, ' ').replace(/ (?=[،؛.!؟…])/gu, '').trim()
      const inside = Boolean(before.trim() || after.trim())
      const sound = made ? (inside ? cut(made, await find(passage, made)) : made) : inside ? await readClearly(passage, (seed) => say(text, tried, sample, spots, seed)) : await say(text, tried, sample, spots)
      await (words.trim().split(/\s+/u).length > SHORT ? player.play : player.playTwice)(HEARD, sound)
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      hearing.value = undefined
    }
  }

  /** Where the words are in a sound, for whoever wants to change them there. Tells in `error` when they are not found. */
  async function locate(passage: Passage, sound: Samples) {
    hearing.value = {}
    error.value = ''
    try {
      const place = await find(passage, sound)
      if (!place) error.value = `«${passage.words}» را در صدا پیدا نکردم. یک برداشت دیگر بساز و دوباره بزن.`
      return place && ([place.from, place.to] as const)
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      hearing.value = undefined
    }
  }

  return { own, words, hearing, error, spellingOf, set, forget, adopt, say, hear, locate }
})
