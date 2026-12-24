import { defineStore } from 'pinia'
import { computed, ref, shallowReactive } from 'vue'
import { actingCost } from '@/application/castVoices'
import { EFFORTS, StoryProduction } from '@/application/produceStory'
import { outdatedTakes, validTakes } from '@/application/project'
import { remedy, type Complaint } from '@/domain/production/revision'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { fa } from '../digits'
import { clipPerformer, productionWith, recognizer, studioPerformer } from '../services'
import { useCasting } from './casting'
import { useLibrary } from './library'
import { usePronunciation } from './pronunciation'
import { useSettings } from './settings'
import { useStory } from './story'

export const useProduction = defineStore('production', () => {
  const settings = useSettings()
  const story = useStory()
  const casting = useCasting()
  const library = useLibrary()
  const pronunciation = usePronunciation()
  const loading = ref<{ what: string; share: number }>()
  const working = ref('')
  const error = ref('')
  const done = ref(0)
  const total = ref(0)
  const startedAt = ref(0)
  let stopper: AbortController | undefined
  let run: Promise<void> | undefined
  /** What is made in this run, in order. It can grow while it is worked through. */
  const queue = shallowReactive<Segment[]>([])
  const place = computed(() => queue.findIndex(({ id }) => id === working.value))
  const waiting = computed(() => new Set(queue.slice(place.value + 1).map(({ id }) => id)))

  const running = computed(() => Boolean(loading.value || working.value))
  const remaining = computed(() => StoryProduction.remaining(story.project))
  const minutesLeft = computed(() => (done.value ? Math.ceil(((Date.now() - startedAt.value) / done.value) * (total.value - done.value) / 60_000) : undefined))
  /** How much of the story is made, from 0 to 1. */
  const share = computed(() => (story.segments.length ? 1 - remaining.value.length / story.segments.length : 0))

  const paid = computed(() => story.project.performer === 'elevenlabs')
  /** Who speaks in these and has no voice in ElevenLabs yet. The others wait, because a voice costs credit. */
  const unhired = (segments: readonly Segment[]) => [...new Set(segments.map(({ speaker }) => speaker))].filter((character) => !story.project.studioVoices[character])
  /** What keeps the story from being made. */
  const missing = computed(() => {
    if (paid.value) return settings.elevenLabsKey.trim() ? '' : 'کلید ElevenLabs را وارد کن.'
    return story.silentCharacters.length ? `صدای ${story.silentCharacters.join('، ')} مانده است.` : ''
  })
  const costOf = (segments: readonly Segment[]) => actingCost(segments) + unhired(segments).reduce((sum, character) => sum + casting.hiringCost(character), 0)

  async function prepare(what: string, load: (onProgress: (share: number) => void) => Promise<void>) {
    loading.value = { what, share: 0 }
    await load((share) => (loading.value = { what, share }))
  }

  /** Makes these. While others are being made, they are next in line. */
  function make(segments: () => readonly Segment[]): Promise<void> {
    if (run) {
      const added = segments().filter(({ id }) => !waiting.value.has(id))
      queue.splice(place.value + 1, 0, ...added)
      total.value += added.length
      return run
    }
    return (run = work(segments).finally(() => (run = undefined)))
  }
  async function work(segments: () => readonly Segment[]) {
    stopper = new AbortController()
    const { signal } = stopper
    error.value = ''
    done.value = 0
    const { project } = story
    const performer = paid.value ? studioPerformer(settings.elevenLabsKey, () => pronunciation.own) : clipPerformer(settings.speechPlace, () => pronunciation.own)
    try {
      await prepare('تشخیص گفتار TinyASR', (progress) => recognizer().prepare(progress))
      if (paid.value) {
        for (const character of unhired([...queue, ...segments()])) {
          if (signal.aborted) return
          await prepare(`صدای ${character} در ElevenLabs`, () => casting.hireFirst(character))
        }
      } else await prepare('مدل گفتار Pokka', (progress) => performer.prepare(progress))
      const asked = queue.map(({ id }) => id)
      queue.push(...segments().filter(({ id }) => !asked.includes(id)))
      total.value = queue.length
      startedAt.value = Date.now()
      // Lines that were added while the voices were made can have a speaker of their own.
      if (paid.value) for (const character of unhired(queue)) await casting.hireFirst(character)
      await productionWith(performer).run(project, queue, paid.value ? EFFORTS.paid : EFFORTS[settings.care], {
        onSegment: (segment) => {
          loading.value = undefined
          working.value = segment.id
        },
        onTakes: async (segment, takes) => {
          await story.setTakes(segment.id, takes)
          done.value++
        },
      }, signal)
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      loading.value = undefined
      working.value = ''
      queue.length = 0
    }
  }

  /** What costs credit is said first, also for a single line. */
  async function agreed(segments: readonly Segment[], question = segments.length === 1 ? 'این حرف را با ElevenLabs بسازم؟' : `${fa(segments.length)} تکه را با ElevenLabs بسازم؟`) {
    if (!paid.value || !segments.length) return true
    const voices = unhired(segments)
    return casting.agreed(question, costOf(segments), voices.length ? `، با ساختن صدای ${voices.join('، ')}` : '')
  }
  async function makeSome(segments: () => readonly Segment[], question?: string) {
    if (await agreed(segments(), question)) await make(segments)
  }
  /** Everything that is still missing. */
  const makeStory = () => makeSome(() => remaining.value, 'قصه را با ElevenLabs بسازم؟')
  /** Takes go out of the story. What ElevenLabs said was paid for, so it stays in the library. */
  async function retire({ id, speaker, text, mood }: Segment, takes: readonly Take[]) {
    for (const take of takes) if (take.voiceId === story.project.studioVoices[speaker]?.id) await library.archive(take.audio, { name: `${speaker}: ${text}`.slice(0, 60), kind: 'voice', mood, tags: [speaker, 'ElevenLabs'] })
    if (takes.length) await story.dropTakes(id, takes.map(({ seed }) => seed))
  }
  async function remake(asked: readonly Segment[]) {
    // As they are now: a pronunciation that was saved a moment ago is not in what the page showed before.
    const segments = story.segments.filter(({ id }) => asked.some((segment) => segment.id === id))
    if (!(await agreed(segments))) return
    const before = new Map(segments.map((segment) => [segment.id, { takes: validTakes(story.project, segment), used: story.chosen.get(segment.id) }]))
    await make(() => segments)
    // The old takes go only when there is a new one: a failure must not leave the line without a sound.
    for (const segment of segments) {
      const { takes, used } = before.get(segment.id)!
      await retire(segment, outdatedTakes(story.project, segment, takes, used))
    }
  }
  const again = (segment: Segment) => remake([segment])

  return {
    loading, working, waiting, error, done, total, running, remaining, share, minutesLeft, paid, missing,
    makeStory, makeSome,
    /** New takes beside those that are there. */
    more: (segment: Segment) => makeSome(() => [segment]),
    /** Only this one, when it has no sound yet. */
    makeOne: (segment: Segment) => makeSome(() => [segment]),
    /** New ones are made, and the earlier takes go. */
    again,
    /** The user says what is wrong: another take without that fault is used, and if there is none, new ones are made. */
    async complain(segment: Segment, complaint: Complaint) {
      const refused = story.chosen.get(segment.id)
      if (!refused) return
      const better = () => remedy(complaint, refused, validTakes(story.project, segment))
      let found = better()
      if (found) await retire(segment, [refused])
      else {
        await again(segment)
        found = better()
      }
      if (found) await story.pin(segment.id, found.seed)
    },
    /** Makes the finished lines again, for example after a word in them got another pronunciation. */
    remake,
    stop: () => stopper?.abort(),
  }
})
