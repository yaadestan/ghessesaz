import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { studioCost, StudioCasting } from '@/application/castVoices'
import type { VoicePreview } from '@/application/ports'
import { briefFor, describeVoice } from '@/domain/casting/voiceBrief'
import type { Mood } from '@/domain/story/mood'
import { recognizer, voiceStudio } from '../services'
import { useSettings } from './settings'
import { useStory } from './story'

/** Making reference clips with ElevenLabs. Every action here spends the user's credit, so each one starts from a button. */
export const useCasting = defineStore('casting', () => {
  const settings = useSettings()
  const story = useStory()
  const busy = ref('')
  const error = ref('')
  const previews = shallowRef<Record<string, VoicePreview[]>>({})
  const descriptions = ref<Record<string, string>>({})

  const casting = () => new StudioCasting(voiceStudio(settings.elevenLabsKey), recognizer())
  const describe = (character: string) => descriptions.value[character] ?? story.project.studioVoices[character]?.description ?? describeVoice(character)
  const missing = (character: string): Mood[] =>
    story.moodsNeeded(character).filter((mood) => !story.project.samples.some((s) => s.character === character && s.mood === mood))
  const cost = (character: string, moods = missing(character)) => studioCost(character, moods, character in story.project.studioVoices)
  const costOfAll = computed(() => story.silentCharacters.reduce((sum, character) => sum + cost(character), 0))

  async function attempt(what: string, work: () => Promise<void>) {
    busy.value = what
    error.value = ''
    try {
      await recognizer().prepare((_, size) => (busy.value = `آماده‌کردن تشخیص گفتار: ${size}`))
      busy.value = what
      await work()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = ''
    }
  }

  async function design(character: string) {
    previews.value = { ...previews.value, [character]: await casting().audition(describe(character)) }
  }

  async function hire(character: string, preview: VoicePreview) {
    const voice = await casting().hire(character, describe(character), preview)
    story.project.studioVoices[character] = voice
    const { [character]: _, ...rest } = previews.value
    previews.value = rest
    await story.save()
  }

  /** The first voice that is offered, for a character without one. */
  async function hireFirst(character: string) {
    if (story.project.studioVoices[character]) return
    await design(character)
    const first = previews.value[character]?.[0]
    if (!first) throw new Error(`ElevenLabs صدایی برای «${character}» نساخت`)
    await hire(character, first)
  }

  async function record(character: string, moods: readonly Mood[]) {
    const voice = story.project.studioVoices[character]
    if (!voice) throw new Error(`برای «${character}» هنوز صدایی انتخاب نشده است`)
    for (const mood of moods) {
      busy.value = `ضبط صدای ${character}`
      await story.addSample(await casting().record(character, mood, voice, briefFor(character, mood)))
    }
  }

  return {
    busy, error, previews, descriptions, describe, missing, cost, costOfAll, hireFirst,
    design: (character: string) => attempt(`ساخت سه صدا برای ${character}`, () => design(character)),
    choose: (character: string, preview: VoicePreview) =>
      attempt(`ضبط صدای ${character}`, async () => {
        await hire(character, preview)
        await record(character, missing(character))
      }),
    recordMood: (character: string, mood: Mood) => attempt(`ضبط صدای ${character}`, () => record(character, [mood])),
    /** From nothing to clips for everyone, with the first voice that is offered. */
    castEveryone: () =>
      attempt('انتخاب صداها', async () => {
        for (const character of [...story.silentCharacters]) {
          busy.value = `ساخت صدا برای ${character}`
          await hireFirst(character)
          await record(character, missing(character))
        }
      }),
  }
})
