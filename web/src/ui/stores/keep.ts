import { defineStore } from 'pinia'
import { computed, ref, shallowRef, toRaw, watch } from 'vue'
import type { Offers } from '@/application/keepOnDisk'
import type { Kept } from '@/application/ports'
import { engineHasFolder, keeper } from '../services'
import { stored } from '../stored'
import { useLibrary } from './library'
import { useProduction } from './production'
import { usePronunciation } from './pronunciation'
import { useStory } from './story'

const SOON = 3000 // ms after a change
const WHILE_MAKING = 60_000 // so that the making is not slowed
const AGAIN = 60_000 // after a failure

/** The copy of the stories and the library on this computer. It does nothing until the engine is found. */
export const useKeep = defineStore('keep', () => {
  const story = useStory()
  const library = useLibrary()
  const production = useProduction()
  const pronunciation = usePronunciation()

  const settings = stored('ghessesaz-keep', { on: true })
  const active = ref(false)
  const offers = shallowRef<Offers>()
  const state = ref<'saving' | 'saved' | 'failed'>('saved')
  const problem = ref('')
  const note = ref('')
  const busy = ref('')

  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let again = false
  let asked = false

  function soon(delay = production.running ? WHILE_MAKING : SOON) {
    // Switched off, the folder is only read: at the start and after what is done with it.
    if (!active.value || (delay && !settings.value.on)) return
    if (!delay) {
      clearTimeout(timer)
      timer = undefined
    }
    // A failure stays on screen until something was written again.
    if (settings.value.on && state.value !== 'failed') state.value = 'saving'
    timer ??= setTimeout(run, delay)
  }

  async function run() {
    clearTimeout(timer)
    timer = undefined
    if (running) return void (again = true)
    running = true
    try {
      const found = await keeper.update({
        push: settings.value.on,
        open: (id) => (story.project.id === id ? toRaw(story.project) : undefined),
        dictionaries: () => pronunciation.own,
      })
      offers.value = found
      if (found.forked) note.value = 'قصه‌ای که این‌جا عوض شد، جای دیگری هم عوض شده بود. هر دو را نگه داشتم.'
      problem.value = ''
      state.value = timer || again ? 'saving' : 'saved'
    } catch (error) {
      problem.value = `نسخهٔ روی کامپیوتر ذخیره نشد؛ قصه در همین مرورگر هست. ${error instanceof Error ? error.message : String(error)}`
      state.value = 'failed'
      timer ??= setTimeout(run, AGAIN)
    } finally {
      running = false
      if (again) {
        again = false
        soon()
      }
    }
  }

  keeper.onChange = () => {
    // Asks the browser, once, not to clear what is here when its disk gets full.
    if (!asked) void navigator.storage?.persist?.()
    asked = true
    soon()
  }
  watch(() => production.running, (making) => !making && timer && void run())
  watch(() => settings.value.on, () => soon(0))
  watch(() => pronunciation.own, () => (story.project.entries.length ? void keeper.touch(story.project.id) : soon()), { deep: true })

  async function start() {
    active.value = await engineHasFolder()
    soon(0)
  }

  async function attempt(what: string, work: () => Promise<void>) {
    busy.value = what
    problem.value = ''
    try {
      await work()
      await run()
    } catch (error) {
      problem.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = ''
    }
  }

  /** Brings a story of the folder here and opens it. */
  const open = (document: Kept) =>
    attempt('آوردن قصه…', async () => {
      const found = await keeper.openStory(document)
      pronunciation.adopt(found.dictionaries)
      await story.open(found.id)
      await story.refresh()
    })
  const bring = (documents: readonly Kept[]) =>
    attempt('آوردن کتابخانه…', async () => {
      await keeper.bringAssets(documents)
      await library.reload()
    })
  const hide = (document: Kept) => attempt('', () => keeper.hide(document))
  const deleteForGood = (document: Kept) => attempt('', () => keeper.deleteForGood(document))

  return { settings, active, offers, state, problem, note, busy, keeping: computed(() => active.value && settings.value.on), start, open, bring, hide, deleteForGood }
})
