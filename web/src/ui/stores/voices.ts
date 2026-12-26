import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { ListedVoice, VoiceQuestion } from '@/application/ports'
import { voiceShelf } from '../services'
import { useSettings } from './settings'
import { useStory } from './story'

export type VoicePlace = 'mine' | 'shared'

/** Ready voices of ElevenLabs for a character: the user's own, or one of the public library. */
export const useVoices = defineStore('voices', () => {
  const settings = useSettings()
  const story = useStory()
  /** Who the voice is for; nothing while the dialog is closed. */
  const character = ref('')
  const place = ref<VoicePlace>('mine')
  const question = ref<VoiceQuestion>({ words: '' })
  const found = shallowRef<ListedVoice[]>([])
  const next = ref<string>()
  const busy = ref('')
  const error = ref('')
  let asked = 0

  async function search(more = false) {
    const mine = ++asked
    if (!settings.elevenLabsKey.trim()) return
    error.value = ''
    busy.value = 'در حال گشتن'
    if (!more) found.value = []
    try {
      const page = await voiceShelf(settings.elevenLabsKey)[place.value](question.value, more ? next.value : undefined)
      // An answer to an older question has no place here.
      if (mine !== asked) return
      found.value = more ? [...found.value, ...page.voices] : page.voices
      next.value = page.next
    } catch (problem) {
      if (mine === asked) error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      if (mine === asked) busy.value = ''
    }
  }

  /** The library is large, so it starts with Persian voices; the user's own are few, so all of them. */
  function look(where: VoicePlace) {
    place.value = where
    question.value = { words: question.value.words, language: where === 'shared' ? 'fa' : undefined }
    void search()
  }

  function open(name: string) {
    character.value = name
    question.value = { words: '' }
    look('mine')
  }

  /**
   * The character gets this voice in ElevenLabs. Clips that are not the user's own go, so that every mood is made again
   * from this voice and the character stays one person.
   */
  async function choose(voice: ListedVoice) {
    const name = character.value
    if (!name || busy.value) return
    error.value = ''
    busy.value = 'گذاشتن صدا'
    const { project } = story
    try {
      const id = await voiceShelf(settings.elevenLabsKey).add(voice, `ghessesaz ${voice.name}`.slice(0, 100))
      await story.setStudioVoice(name, { id, name: voice.name, description: voice.about }, project)
      await story.changeOf(project, ({ samples }) => ({ samples: samples.filter((sample) => sample.character !== name || ['recorded', 'uploaded'].includes(sample.source)) }))
      character.value = ''
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = ''
    }
  }

  return { character, place, question, found, next, busy, error, search, look, open, choose, close: () => (character.value = '') }
})
