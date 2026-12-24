import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { engineIsRunning, type SpeechPlace } from '../services'

const KEY = 'ghessesaz-elevenlabs-key'

export const useSettings = defineStore('settings', () => {
  const elevenLabsKey = ref(localStorage.getItem(KEY) ?? '')
  const engineFound = ref(false)
  const speechPlace = ref<SpeechPlace>('browser')
  const care = ref<'quick' | 'careful'>('careful')

  watch(elevenLabsKey, (key) => (key.trim() ? localStorage.setItem(KEY, key.trim()) : localStorage.removeItem(KEY)))

  /** The local engine is several times faster, so it is used when it runs. */
  async function findEngine() {
    engineFound.value = await engineIsRunning()
    if (engineFound.value) speechPlace.value = 'engine'
    else care.value = 'quick'
  }

  return { elevenLabsKey, engineFound, speechPlace, care, findEngine }
})
