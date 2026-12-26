import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { Project } from '@/application/project'
import { trim } from '@/domain/audio/signal'
import type { Segment } from '@/domain/production/segment'
import { NO_MICROPHONE, useMicrophone } from '../microphone'
import { usePlayer } from '../player'
import { useStory } from './story'

const SHORTEST = 2400 // samples

/** The user says a line themselves; it becomes one of its takes, and is used. */
export const useRecorder = defineStore('recorder', () => {
  const story = useStory()
  const player = usePlayer()
  const microphone = useMicrophone()
  /** The id of the segment that is being recorded. */
  const recording = ref('')
  const error = ref('')
  let line: { segment: Segment; made: Project } | undefined
  let waiting = false

  async function start(segment: Segment) {
    player.stop()
    error.value = ''
    waiting = true
    line = { segment, made: story.project }
    try {
      if (await microphone.start()) recording.value = segment.id
    } catch {
      error.value = NO_MICROPHONE
    } finally {
      waiting = false
    }
  }
  async function finish() {
    const said = line
    recording.value = ''
    const recorded = await microphone.stop()
    if (!recorded || !said) return
    const sound = trim(recorded)
    if (sound.length < SHORTEST) return void (error.value = 'صدایی نشنیدم. میکروفون را نگاه کن و دوباره بگو.')
    try {
      await story.addOwnTake(said.segment, sound, said.made)
    } catch (problem) {
      error.value = `صدایت به قصه اضافه نشد. ${problem instanceof Error ? problem.message : String(problem)}`
    }
  }
  /** Starts, and ends what was started. */
  const toggle = (segment: Segment) => (waiting ? undefined : recording.value ? finish() : start(segment))
  // Nobody sees the button that ends it any more.
  function drop() {
    recording.value = ''
    microphone.drop()
  }
  watch(() => story.project.id, drop)

  return { recording, error, toggle, drop }
})
