import { defineStore } from 'pinia'
import { computed, ref, shallowReactive } from 'vue'
import { actingCost } from '@/application/castVoices'
import { EFFORTS, StoryProduction } from '@/application/produceStory'
import { unsettled, type VoiceSettler } from '@/application/settleVoices'
import { MOODS } from '@/domain/story/mood'
import { clipOf, outdatedTakes, spokenFrom, validTakes, type Project } from '@/application/project'
import { remedy, type Complaint } from '@/domain/production/revision'
import { segmentsOf, type Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { fa } from '../digits'
import { clipPerformer, productionWith, recognizer, studioPerformer, voiceEar, voiceSettler } from '../services'
import { useCasting } from './casting'
import { useLibrary } from './library'
import { usePronunciation } from './pronunciation'
import { useSettings } from './settings'
import { useStory } from './story'
import { useTroupe } from './troupe'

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
  /** How often the user stopped: what waited for its turn then is not made either. */
  let stops = 0
  /** The story that the run makes; the user may open another one meanwhile. */
  const runsFor = ref({ id: '', title: '' })
  /** Who waits for the new takes of a segment. */
  const arrived = new Map<string, () => void>()
  /** What is made in this run, in order. It can grow while it is worked through. */
  const queue = shallowReactive<Segment[]>([])
  const place = computed(() => queue.findIndex(({ id }) => id === working.value))
  const waiting = computed(() => new Set(queue.slice(place.value + 1).map(({ id }) => id)))

  const running = computed(() => Boolean(loading.value || working.value))
  /** The name of the story that is being made, when another one is open. */
  const elsewhere = computed(() => (running.value && runsFor.value.id !== story.project.id ? runsFor.value.title : ''))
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
    if (run && runsFor.value.id !== story.project.id) {
      // Lines of another story wait for this run, and are made only if that story is still open then.
      const theirs = story.project.id
      const before = stops
      return run.then(() => (story.project.id === theirs && stops === before ? make(segments) : undefined))
    }
    if (run) {
      const added = segments().filter(({ id }) => !waiting.value.has(id))
      queue.splice(place.value + 1, 0, ...added)
      total.value += added.length
      return run
    }
    runsFor.value = { id: story.project.id, title: story.project.title }
    return (run = work(segments).finally(() => (run = undefined)))
  }
  /** Before a character speaks for the first time, the program looks for the sound that the model can keep to. */
  async function settle(settler: VoiceSettler, project: Project, segment: Segment, signal: AbortSignal) {
    for (const clip of unsettled(project, [segment])) {
      loading.value = { what: `صدای ${clip.character} (${MOODS[clip.mood]}) تا همه‌جا یک نفر بماند`, share: 0 }
      const calm = clipOf(project, clip.character, 'neutral')
      const sound = await settler.settle(clip, calm && calm !== clip ? { clip: calm.audio, settled: spokenFrom(project, calm) } : undefined, signal, (share) => (loading.value = { ...loading.value!, share }))
      if (!sound) return
      await story.setSettled(clip, sound, project)
    }
  }
  async function work(segments: () => readonly Segment[]) {
    stopper = new AbortController()
    const { signal } = stopper
    error.value = ''
    done.value = 0
    const { project } = story
    const studio = paid.value
    const open = () => story.project.id === project.id
    const asked_for = segments()
    const performer = studio ? studioPerformer(settings.elevenLabsKey, () => pronunciation.own) : clipPerformer(settings.speechPlace, () => pronunciation.own)
    try {
      await prepare('تشخیص گفتار TinyASR', (progress) => recognizer().prepare(progress))
      if (studio) {
        for (const character of unhired([...queue, ...asked_for])) {
          // A voice is made from the script that is open.
          if (signal.aborted || !open()) return
          await prepare(`صدای ${character} در ElevenLabs`, () => casting.hireFirst(character))
        }
      } else await prepare('مدل گفتار Pokka', (progress) => performer.prepare(progress))
      const asked = queue.map(({ id }) => id)
      // Read again for what changed while the model loaded, unless that would be another story's.
      queue.push(...(open() ? segments() : asked_for).filter(({ id }) => !asked.includes(id)))
      total.value = queue.length
      startedAt.value = Date.now()
      // Lines that were added while the voices were made can have a speaker of their own.
      if (studio) for (const character of unhired(queue)) if (open()) await casting.hireFirst(character)
      const ear = studio ? undefined : await voiceEar()
      const settler = ear && voiceSettler(settings.speechPlace, ear)
      await productionWith(performer, ear).run(project, queue, studio ? EFFORTS.paid : EFFORTS[settings.care], {
        onSegment: async (segment) => {
          if (settler) await settle(settler, project, segment, signal)
          loading.value = undefined
          working.value = segment.id
        },
        onTakes: async (segment, takes) => {
          await story.setTakes(segment.id, takes, project)
          arrived.get(segment.id)?.()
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
  /** From wherever the story stands to its whole sound, with what the program thinks is right. Only for the free voices. */
  async function finishAlone() {
    if (paid.value) return
    const { id } = story.project
    if (story.guesses) await story.trustGuesses()
    if (story.project.id === id && story.silentCharacters.length) await useTroupe().castReady()
    if (story.project.id === id && !missing.value) await makeStory()
  }
  /** Takes go out of the story. What ElevenLabs said was paid for, so it stays in the library. */
  async function retire({ id, speaker, text, mood }: Segment, takes: readonly Take[], made: Project) {
    for (const take of takes) if (take.by || take.voiceId === story.owner(made).studioVoices[speaker]?.id) await library.archive(take.audio, { name: `${speaker}: ${text}`.slice(0, 60), kind: 'voice', mood, tags: [speaker, 'ElevenLabs'] })
    if (takes.length) await story.dropTakes(id, takes.map(({ seed }) => seed), made)
  }
  async function remake(asked: readonly Segment[]) {
    // As they are now: a pronunciation that was saved a moment ago is not in what the page showed before.
    const segments = story.segments.filter(({ id }) => asked.some((segment) => segment.id === id))
    const { project } = story
    if (!(await agreed(segments)) || story.project.id !== project.id) return
    const before = new Map(segments.map((segment) => [segment.id, { takes: validTakes(story.project, segment), used: story.chosen.get(segment.id) }]))
    // A run can go on with the rest of the story for long: the new takes are used as soon as they are there.
    const all = Promise.all(segments.map(({ id }) => new Promise<void>((resolve) => arrived.set(id, resolve))))
    await Promise.race([make(() => segments), all])
    for (const { id } of segments) arrived.delete(id)
    // The old takes go only when there is a new one: a failure must not leave the line without a sound.
    for (const segment of segments) {
      const { takes, used } = before.get(segment.id)!
      await retire(segment, outdatedTakes(story.owner(project), segment, takes, used), project)
    }
  }
  const again = (segment: Segment) => remake([segment])
  function stop() {
    stops++
    stopper?.abort()
  }
  // Nobody will hear a story that is deleted.
  story.$onAction(({ name, args, after }) => {
    if (name === 'remove') after(() => void (args[0] === runsFor.value.id && stopper?.abort()))
  })

  return {
    loading, working, waiting, error, done, total, running, elsewhere, remaining, share, minutesLeft, paid, missing,
    makeStory, makeSome, finishAlone,
    /** New takes beside those that are there. */
    more: (segment: Segment) => makeSome(() => [segment]),
    /** Only this one, when it has no sound yet. */
    makeOne: (segment: Segment) => makeSome(() => [segment]),
    /** New ones are made, and the earlier takes go. */
    again,
    /** The user says what is wrong: another take without that fault is used, and if there is none, new ones are made. */
    async complain(segment: Segment, complaint: Complaint) {
      const { project } = story
      const refused = story.chosen.get(segment.id)
      if (!refused) return
      const better = () => remedy(complaint, refused, validTakes(story.owner(project), segment))
      let found = better()
      if (found) await retire(segment, [refused], project)
      else {
        await again(segment)
        found = better()
      }
      if (found && segmentsOf(story.owner(project).entries).some(({ id }) => id === segment.id)) await story.pin(segment.id, found.seed, project)
    },
    /** Makes the finished lines again, for example after a word in them got another pronunciation. */
    remake,
    stop,
  }
})
