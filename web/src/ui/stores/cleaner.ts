import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { seconds, type Samples } from '@/domain/audio/signal'
import { isolatorCost } from '@/domain/production/improve'
import { soundCleaner } from '../services'
import { useAccount } from './account'
import { useSettings } from './settings'

/** A recording to clean, and what becomes of the clean one. The place that keeps it also knows how to go back. */
export interface Cleaning {
  title: string
  sound: Samples
  /** What happens when the clean one is kept, and how the old one comes back. */
  note: string
  keep(clean: Samples): Promise<unknown>
}

/** ElevenLabs takes noise and music away from a recording; before and after are heard before anything changes. */
export const useCleaner = defineStore('cleaner', () => {
  const settings = useSettings()
  const account = useAccount()
  const subject = shallowRef<Cleaning>()
  const cleaned = shallowRef<Samples>()
  let running: Cleaning | undefined
  const busy = ref(false)
  const error = ref('')
  const cost = computed(() => (subject.value ? isolatorCost(seconds(subject.value.sound)) : 0))

  function open(wanted: Cleaning) {
    // What is being cleaned is shown again; it is paid for.
    if (busy.value) return void (subject.value = running)
    subject.value = wanted
    cleaned.value = undefined
    error.value = ''
  }

  async function run() {
    const wanted = subject.value
    if (!wanted || busy.value) return
    busy.value = true
    running = wanted
    error.value = ''
    try {
      const sound = await soundCleaner(settings.elevenLabsKey).isolate(wanted.sound)
      cleaned.value = sound
      subject.value = wanted
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = false
      void account.refresh()
    }
  }

  async function keep() {
    const [wanted, sound] = [subject.value, cleaned.value]
    if (!wanted || !sound) return
    try {
      await wanted.keep(sound)
      subject.value = undefined
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    }
  }

  return { subject, cleaned, busy, error, cost, open, run, keep, close: () => (subject.value = undefined) }
})
