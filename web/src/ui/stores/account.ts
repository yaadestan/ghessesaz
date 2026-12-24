import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import type { StudioUsage } from '@/application/ports'
import { voiceStudio } from '../services'
import { useSettings } from './settings'

/** The credits and the plan of the ElevenLabs account. Asking costs nothing. */
export const useAccount = defineStore('account', () => {
  const settings = useSettings()
  const usage = shallowRef<StudioUsage>()
  /** Why they are not known, for example a key without «User (Read)». */
  const problem = ref('')
  const left = computed(() => usage.value && Math.max(0, usage.value.limit - usage.value.used))
  watch(() => settings.elevenLabsKey, () => (usage.value = undefined))

  async function refresh() {
    const key = settings.elevenLabsKey.trim()
    if (!key) return
    problem.value = ''
    try {
      const found = await voiceStudio(key).usage()
      if (key === settings.elevenLabsKey.trim()) usage.value = found
    } catch (error) {
      usage.value = undefined
      problem.value = error instanceof Error ? error.message : String(error)
    }
  }

  return { usage, left, problem, refresh }
})
