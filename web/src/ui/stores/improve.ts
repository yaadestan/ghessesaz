import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Project } from '@/application/project'
import { improvable, samePerson, type Improvable } from '@/application/improveLines'
import { VoiceGone } from '@/application/ports'
import { dictionaryOf } from '@/application/dictionary'
import { byNeed, costOf, talks, withinBudget } from '@/domain/production/improve'
import type { Segment } from '@/domain/production/segment'
import { isSound, type Take } from '@/domain/production/take'
import { paidTake, paidTalk, recognizer } from '../services'
import { fa } from '../digits'
import { stored } from '../stored'
import { useAccount } from './account'
import { usePronunciation } from './pronunciation'
import { useSameVoice } from './sameVoice'
import { useSettings } from './settings'
import { useStory } from './story'

/** A line that was made in this run of the dialog. */
export interface Improved {
  segment: Segment
  take: Take
}

/** Single lines of a Pokka story, acted by ElevenLabs. Only the button of the dialog spends, and never more than the user allowed. */
export const useImprove = defineStore('improve', () => {
  const story = useStory()
  const settings = useSettings()
  const sameVoice = useSameVoice()
  const pronunciation = usePronunciation()
  const account = useAccount()
  const open = ref(false)
  /** The lines the dialog was opened for; without them, the program proposes. */
  const asked = shallowRef<string[]>()
  const ticked = ref(new Set<string>())
  const busy = ref('')
  const error = ref('')
  const done = shallowRef<Improved[]>([])
  /** Lines that follow each other are said as one talk. */
  const together = ref(false)
  /** Credits that one run may cost. */
  const budget = stored('ghessesaz-budget', { credits: 1000 })

  const dictionary = () => dictionaryOf('elevenlabs', pronunciation.own)
  const priced = (segments: readonly Segment[]) => improvable(story.project, segments, dictionary())
  const rows = computed<Improvable[]>(() => {
    if (!open.value) return []
    const found = priced(story.segments)
    return asked.value ? found.filter(({ id }) => asked.value!.includes(id)) : byNeed(found.filter(({ reason }) => reason))
  })
  const proposals = computed(() => priced(story.segments).filter(({ reason }) => reason).length)
  const chosen = computed(() => rows.value.filter(({ id }) => ticked.value.has(id)))
  const total = computed(() => costOf(chosen.value))
  const overBudget = computed(() => total.value > budget.value.credits)
  /** Clips of a real person that the studio would have to copy. */
  const copied = computed(() => {
    const people = [...new Set(chosen.value.map(({ segment }) => segment.speaker))]
    return people.filter((character) => {
      const person = samePerson(story.project, character)
      return person && 'copyOf' in person && ['recorded', 'uploaded', 'library'].includes(person.copyOf.source)
    })
  })

  /** Lines that were asked for are ticked, and proposals too; when all are shown, only those with a reason. */
  const tick = () => (ticked.value = new Set(withinBudget(asked.value?.length === story.segments.length ? rows.value.filter(({ reason }) => reason) : rows.value, budget.value.credits).map(({ id }) => id)))
  function show(segments?: readonly Segment[]) {
    asked.value = segments?.map(({ id }) => id)
    done.value = []
    error.value = ''
    open.value = true
    tick()
    void account.refresh()
  }
  function toggle(id: string) {
    const next = new Set(ticked.value)
    if (!next.delete(id)) next.add(id)
    ticked.value = next
  }

  async function voiceFor(character: string, project: Project): Promise<{ id: string; forget?: () => Promise<void> }> {
    const person = samePerson(project, character)
    if (!person) throw new Error(`«${character}» صدای نمونه ندارد`)
    if ('hired' in person) return { id: person.hired }
    return { id: await sameVoice.copyOf(person.copyOf, undefined, (what) => (busy.value = what)), forget: () => sameVoice.forgetCopy(person.copyOf) }
  }

  async function make(segment: Segment, project: Project): Promise<Take> {
    const voice = await voiceFor(segment.speaker, project)
    busy.value = `ElevenLabs دارد جملهٔ ${segment.speaker} را می‌گوید`
    const act = (id: string) => paidTake(settings.elevenLabsKey, () => pronunciation.own, project, segment, id)
    return act(voice.id).catch(async (problem: unknown) => {
      // A copy that was removed from the account is made again; a voice that was chosen is not replaced without asking.
      if (!(problem instanceof VoiceGone) || !voice.forget) throw problem
      await voice.forget()
      return act((await voiceFor(segment.speaker, project)).id)
    })
  }

  /** Lines that follow each other, in one request. */
  async function makeTalk(segments: readonly Segment[], project: Project): Promise<Take[]> {
    const voices: Record<string, { id: string; forget?: () => Promise<void> }> = {}
    const gather = async () => {
      for (const { speaker } of segments) voices[speaker] ??= await voiceFor(speaker, project)
      busy.value = `ElevenLabs دارد ${fa(segments.length)} جمله را پشت هم می‌گوید`
      return paidTalk(settings.elevenLabsKey, () => pronunciation.own, project, segments, Object.fromEntries(Object.entries(voices).map(([name, { id }]) => [name, id])))
    }
    return gather().catch(async (problem: unknown) => {
      const copies = Object.entries(voices).filter(([, voice]) => voice.forget)
      if (!(problem instanceof VoiceGone) || !copies.length) throw problem
      for (const [name, { forget }] of copies) await forget!().then(() => delete voices[name])
      return gather()
    })
  }

  async function run() {
    if (busy.value || overBudget.value || !chosen.value.length) return
    error.value = ''
    const { project } = story
    const wanted = [...chosen.value]
    const pins: Record<string, number> = {}
    let spent = 0
    try {
      busy.value = 'آماده کردن تشخیص گفتار'
      await recognizer().prepare((_, size) => (busy.value = `آماده‌کردن تشخیص گفتار: ${size}`))
      const jobs = together.value ? talks(story.segments.map((segment) => segment.id), wanted, ({ segment }) => segment.speaker) : wanted.map((line) => [line])
      for (const job of jobs) {
        const cost = costOf(job)
        // The dialog was closed, another story was opened, or the next request would pass the limit.
        if (!open.value || story.project.id !== project.id || spent + cost > budget.value.credits) break
        const segments = job.map(({ segment }) => segment)
        const takes = segments.length > 1 ? await makeTalk(segments, project) : [await make(segments[0]!, project)]
        spent += cost
        for (const [i, segment] of segments.entries()) {
          const take = takes[i]!
          await story.addTake(segment.id, take, project)
          pins[segment.id] = take.seed
          done.value = [...done.value, { segment, take }]
          ticked.value.delete(segment.id)
        }
      }
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      // What was paid for is used, also when a later line failed.
      if (Object.keys(pins).length) await story.pinAll(pins, project)
      busy.value = ''
      void account.refresh()
    }
  }

  return { together, open, asked, rows, proposals, chosen, ticked, total, overBudget, budget, copied, busy, error, done, priced, tick, toggle, show, close: () => (open.value = false), run, voiceFor, isSound }
})
