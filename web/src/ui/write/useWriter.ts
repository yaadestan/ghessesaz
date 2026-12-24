import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { checkStory, correctScript, writeScript } from '@/application/writeScript'
import type { PromptWishes } from '@/domain/story/promptWishes'
import { isScript, spokenWords, type Flaw } from '@/domain/story/scriptReview'
import { useSettings } from '../stores/settings'

/** Writes and corrects the script inside the program. `answer` grows while it is written; after a stop or an error, what was written stays, but a half-corrected script does not. */
export function useWriter(story: Ref<string>, wishes: Ref<PromptWishes>, answer: Ref<string>) {
  const settings = useSettings()
  const working = ref<'writing' | 'correcting' | 'checking'>()
  const problem = ref('')
  /** What the last work replaced, to go back to. */
  const before = ref('')
  let stopper: AbortController | undefined

  async function work(kind: 'writing' | 'correcting', does: (signal: AbortSignal) => Promise<string>): Promise<boolean> {
    if (working.value) return false
    const old = answer.value
    working.value = kind
    problem.value = ''
    stopper = new AbortController()
    const { signal } = stopper
    try {
      answer.value = await does(signal)
      before.value = old
      return true
    } catch (error) {
      if (!signal.aborted) problem.value = error instanceof Error ? error.message : String(error)
      if (kind === 'writing' && isScript(answer.value)) {
        before.value = old
        problem.value += ' آنچه تا این‌جا نوشته شد در قدم بعد هست.'
      } else answer.value = old
      return false
    } finally {
      working.value = undefined
    }
  }
  const grow = (text: string) => (answer.value = text)
  const write = () => work('writing', (signal) => writeScript(settings.assistant!, story.value, wishes.value, grow, signal))
  const correct = (script: string, flaws: readonly Flaw[]) => work('correcting', (signal) => correctScript(settings.assistant!, story.value, wishes.value, script, flaws, grow, signal))
  /** Holes in the plot, once somebody looked for them. They hold for the text that was read. */
  const holes = shallowRef<Flaw[]>()
  watch(answer, () => (holes.value = undefined))
  async function check(script: string) {
    if (working.value) return
    working.value = 'checking'
    problem.value = ''
    stopper = new AbortController()
    const { signal } = stopper
    try {
      holes.value = await checkStory(settings.assistant!, script, signal)
    } catch (error) {
      if (!signal.aborted) problem.value = error instanceof Error ? error.message : String(error)
    } finally {
      working.value = undefined
    }
  }
  const goBack = () => ([answer.value, before.value] = [before.value, ''])
  const stop = () => stopper?.abort()
  onBeforeUnmount(stop)

  return { working, problem, before, words: computed(() => (working.value ? spokenWords(answer.value) : 0)), write, correct, check, holes, goBack, stop }
}
