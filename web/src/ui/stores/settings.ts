import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { SoundMaker } from '@/domain/library/soundMakers'
import { stored } from '../stored'
import { firstChoice, WRITERS, writingModels, type Writer } from '@/domain/story/writers'
import { assistantAt, engineIsRunning, type SpeechPlace } from '../services'

/** A text that the browser remembers. */
function kept(name: string) {
  const value = ref(localStorage.getItem(name) ?? '')
  watch(value, (now) => (now.trim() ? localStorage.setItem(name, now.trim()) : localStorage.removeItem(name)))
  return value
}

export const useSettings = defineStore('settings', () => {
  const elevenLabsKey = kept('ghessesaz-elevenlabs-key')
  const falKey = kept('ghessesaz-fal-key')
  const engineFound = ref(false)
  /** Known only after asking, so that nothing for website visitors flashes up in the program. */
  const engineAbsent = ref(false)
  const speechPlace = ref<SpeechPlace>('browser')
  const care = ref<'quick' | 'careful'>('careful')

  const chosenMaker = kept('ghessesaz-sound-maker')
  /** Who makes sounds from descriptions: as chosen, or the first that is ready to work. */
  const soundMaker = computed<SoundMaker>({
    get: () => {
      const chosen = chosenMaker.value as SoundMaker | ''
      if (chosen && (chosen !== 'computer' || engineFound.value)) return chosen
      return elevenLabsKey.value.trim() ? 'elevenlabs' : falKey.value.trim() ? 'fal' : engineFound.value ? 'computer' : 'fal'
    },
    set: (maker) => (chosenMaker.value = maker),
  })
  const canMakeSounds = computed(() => ({ computer: engineFound.value, fal: Boolean(falKey.value.trim()), elevenlabs: Boolean(elevenLabsKey.value.trim()) })[soundMaker.value])

  const writers = stored('ghessesaz-writers', { chosen: 'gemini' as Writer, address: '', keys: {} as Partial<Record<Writer, string>>, models: {} as Partial<Record<Writer, string>> })
  const writerAddress = computed(() => WRITERS[writers.value.chosen].address || writers.value.address)
  /** The assistant that writes scripts inside the program; none until it has what it needs. */
  const assistant = computed(() => {
    const { chosen, keys, models } = writers.value
    return writerAddress.value.trim() && models[chosen] && (keys[chosen]?.trim() || !WRITERS[chosen].keys) ? assistantAt(writerAddress.value, keys[chosen] ?? '', models[chosen]) : undefined
  })
  /** The models of the chosen service that can write; it also tells whether the key works. */
  async function findModels(): Promise<string[]> {
    const { chosen, keys, models } = writers.value
    const found = writingModels(await assistantAt(writerAddress.value, keys[chosen] ?? '', '').models())
    if (!found.includes(models[chosen] ?? '')) models[chosen] = firstChoice(chosen, found)
    return found
  }

  /** The local engine is several times faster, so it is used when it runs. */
  async function findEngine() {
    engineFound.value = await engineIsRunning()
    if (engineFound.value) speechPlace.value = 'engine'
    else care.value = 'quick'
    engineAbsent.value = !engineFound.value
  }

  return { writers, writerAddress, assistant, findModels, elevenLabsKey, falKey, soundMaker, canMakeSounds, engineFound, engineAbsent, speechPlace, care, findEngine }
})
