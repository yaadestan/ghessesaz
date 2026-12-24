import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { actingCost } from '@/application/castVoices'
import { EFFORTS, StoryProduction } from '@/application/produceStory'
import { validTakes } from '@/application/project'
import { remedy, type Complaint } from '@/domain/production/revision'
import type { Segment } from '@/domain/production/segment'
import type { Mood } from '@/domain/story/mood'
import { clipPerformer, recognizer, studioPerformer, voiceStudio } from '../services'
import { useCasting } from './casting'
import { useSettings } from './settings'
import { useStory } from './story'

export const useProduction = defineStore('production', () => {
  const settings = useSettings()
  const story = useStory()
  const casting = useCasting()
  const loading = ref<{ what: string; share: number }>()
  const working = ref('')
  const error = ref('')
  const done = ref(0)
  const total = ref(0)
  const startedAt = ref(0)
  let stopper: AbortController | undefined

  const running = computed(() => Boolean(loading.value || working.value))
  const remaining = computed(() => StoryProduction.remaining(story.project))
  const minutesLeft = computed(() => (done.value ? Math.ceil(((Date.now() - startedAt.value) / done.value) * (total.value - done.value) / 60_000) : undefined))
  /** How much of the story is made, from 0 to 1. */
  const share = computed(() => (story.segments.length ? 1 - remaining.value.length / story.segments.length : 0))

  const paid = computed(() => story.project.performer === 'elevenlabs')
  /** Characters that ElevenLabs has no voice for yet. */
  const unhired = computed(() => story.characters.filter((character) => !story.project.studioVoices[character]))
  /** What keeps the story from being made. */
  const missing = computed(() => {
    if (paid.value) return settings.elevenLabsKey.trim() ? '' : 'کلید ElevenLabs را وارد کن.'
    return story.silentCharacters.length ? `صدای ${story.silentCharacters.join('، ')} مانده است.` : ''
  })
  const costOfRest = computed(() => actingCost(remaining.value) + unhired.value.reduce((sum, character) => sum + casting.cost(character, []), 0))

  async function prepare(what: string, load: (onProgress: (share: number) => void) => Promise<void>) {
    loading.value = { what, share: 0 }
    await load((share) => (loading.value = { what, share }))
  }

  async function make(segments: () => readonly Segment[]) {
    if (running.value) return
    stopper = new AbortController()
    const { signal } = stopper
    error.value = ''
    done.value = 0
    const { project } = story
    const performer = paid.value ? studioPerformer(settings.elevenLabsKey) : clipPerformer(settings.speechPlace)
    try {
      await prepare('تشخیص گفتار TinyASR', (progress) => recognizer().prepare(progress))
      if (paid.value) {
        for (const character of unhired.value) {
          if (signal.aborted) return
          await prepare(`صدای ${character} در ElevenLabs`, () => casting.hireFirst(character))
        }
      } else await prepare('مدل گفتار Pokka', (progress) => performer.prepare(progress))
      const wanted = segments()
      total.value = wanted.length
      startedAt.value = Date.now()
      await new StoryProduction(performer, recognizer()).run(project, wanted, paid.value ? EFFORTS.paid : EFFORTS[settings.care], {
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
    }
  }

  async function again(segment: Segment) {
    if (running.value) return
    await story.reject(segment.id)
    await make(() => [segment])
  }

  return {
    loading, working, error, done, total, running, remaining, share, minutesLeft, paid, missing, costOfRest,
    makeAll: () => make(() => remaining.value),
    /** The take in use goes, and new ones are made. */
    again,
    /** The user says what is wrong: another take without that fault is used, and if there is none, new ones are made. */
    async complain(segment: Segment, complaint: Complaint) {
      const refused = story.chosen.get(segment.id)
      if (!refused || running.value) return
      const better = () => remedy(complaint, refused, validTakes(story.project, segment))
      let found = better()
      if (found) await story.reject(segment.id)
      else {
        await again(segment)
        found = better()
      }
      if (found) await story.pin(segment.id, found.seed)
    },
    async respell(segment: Segment, word: string, use: string) {
      await story.pronounce(word, use)
      await again(segment)
    },
    async changeMood(segment: Segment, mood: Mood) {
      await story.setMood(segment.lineIds, mood)
      await make(() => remaining.value.filter(({ lineIds }) => lineIds.some((id) => segment.lineIds.includes(id))))
    },
    /** The credit left in the ElevenLabs account; nothing when the key may not read it. */
    creditLeft: () => voiceStudio(settings.elevenLabsKey).usage().then(({ used, limit }) => limit - used, () => undefined),
    stop: () => stopper?.abort(),
  }
})
