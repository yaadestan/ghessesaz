import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { doubts, untimed, withTimes, type Doubt } from '@/application/review'
import type { RestStyle } from '@/domain/prosody/style'
import { recognizer } from '../services'
import { useStory } from './story'

const PATIENCE = 30 // ms of work without a rest

/** Going through the finished story: what may be wrong, one line after another, and how much the voices rest. */
export const useReview = defineStore('review', () => {
  const story = useStory()
  const open = ref(false)
  const found = shallowRef<readonly Doubt[]>([])
  const looking = ref(false)
  let latest = 0
  async function look() {
    const mine = ++latest
    looking.value = true
    const all: Doubt[] = []
    let since = performance.now()
    for (const doubt of doubts(story.project)) {
      if (doubt) all.push(doubt)
      if (performance.now() - since < PATIENCE) continue
      await new Promise((resolve) => setTimeout(resolve))
      if (mine !== latest) return
      since = performance.now()
    }
    found.value = all.toSorted((a, b) => b.score - a.score)
    looking.value = false
  }
  watch(() => [open.value, story.chosen, story.project.pins], () => open.value && look())

  /** Stories of earlier versions: their takes have to be heard once more, not made again. */
  const old = computed(() => untimed(story.project))
  const timing = ref<{ share: number }>()
  const error = ref('')
  let stopped = false
  async function time() {
    if (timing.value) return
    const { project } = story
    const all = old.value
    stopped = false
    error.value = ''
    timing.value = { share: 0 }
    try {
      await recognizer().prepare(() => {})
      for (const [i, { segment, take }] of all.entries()) {
        if (stopped) break
        const timed = withTimes(segment, take, await recognizer().words(take.audio))
        const takes = (story.project.id === project.id ? story.project : project).takes[segment.id] ?? []
        // The take may have gone while it was heard.
        if (takes.some(({ seed }) => seed === take.seed)) await story.setTakes(segment.id, takes.map((one) => (one.seed === take.seed ? timed : one)), project)
        timing.value = { share: (i + 1) / all.length }
      }
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      timing.value = undefined
    }
  }

  return {
    open, found, looking, old, timing, error, time,
    stopTiming: () => void (stopped = true),
    setRests: (rests: RestStyle) => story.change({ rests }),
    /** The user listened and it is right. */
    accept: ({ segment, take }: Doubt) => story.pin(segment.id, take.seed),
  }
})
