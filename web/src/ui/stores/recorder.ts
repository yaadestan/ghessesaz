import { defineStore } from 'pinia'
import { ref } from 'vue'
import { trim } from '@/domain/audio/signal'
import type { Segment } from '@/domain/production/segment'
import { Microphone } from '@/infrastructure/audio/microphone'
import { usePlayer } from '../player'
import { useStory } from './story'

/** The user says a line themselves; it becomes one of its takes, and is used. */
export const useRecorder = defineStore('recorder', () => {
  const story = useStory()
  const player = usePlayer()
  /** The id of the segment that is being recorded. */
  const recording = ref('')
  const error = ref('')
  let microphone: Microphone | undefined
  let waiting = false

  async function start(segment: Segment) {
    player.stop()
    error.value = ''
    waiting = true
    try {
      microphone = await Microphone.start()
      recording.value = segment.id
    } catch {
      error.value = 'به میکروفون دسترسی ندارم. در نوار آدرس مرورگر اجازه‌اش را بده.'
    } finally {
      waiting = false
    }
  }
  async function finish(segment: Segment) {
    const recorded = microphone
    microphone = undefined
    recording.value = ''
    if (!recorded) return
    const sound = trim(await recorded.stop())
    if (sound.length < 2400) return void (error.value = 'صدایی نشنیدم. میکروفون را نگاه کن و دوباره بگو.')
    await story.addOwnTake(segment, sound)
  }
  /** Starts, and ends what was started. */
  const toggle = (segment: Segment) => (waiting ? undefined : recording.value ? finish(story.segments.find(({ id }) => id === recording.value) ?? segment) : start(segment))

  return { recording, error, toggle }
})
