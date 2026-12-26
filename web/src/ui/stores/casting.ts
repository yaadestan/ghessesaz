import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { clipsCost } from '@/application/castVoices'
import { clipOf, type Project } from '@/application/project'
import type { VoiceEar } from '@/application/settleVoices'
import type { VoicePreview } from '@/application/ports'
import { auditionLines, auditionText, type AuditionLine } from '@/domain/casting/audition'
import type { VoiceBrief } from '@/domain/casting/voiceBrief'
import { MOODS, type Mood } from '@/domain/story/mood'
import { confirmed } from '../ask'
import { fa } from '../digits'
import { recognizer, studioCasting, voiceEar } from '../services'
import { useAccount } from './account'
import { usePronunciation } from './pronunciation'
import { useSettings } from './settings'
import { useStory } from './story'
import { useTroupe } from './troupe'

/** Making reference clips with ElevenLabs. Every action here spends the user's credit, so each one starts from a button. */
/** A voice that is offered, and what it says. */
interface Offer extends VoicePreview {
  lines: AuditionLine[]
}

export const useCasting = defineStore('casting', () => {
  const settings = useSettings()
  const story = useStory()
  const account = useAccount()
  const troupe = useTroupe()
  const pronunciation = usePronunciation()
  const busy = ref('')
  const error = ref('')
  /** What the user should know after a voice was chosen. */
  const note = ref('')
  const previews = shallowRef<Record<string, Offer[]>>({})
  const descriptions = ref<Record<string, string>>({})

  const casting = (ear?: VoiceEar) => studioCasting(settings.elevenLabsKey, pronunciation.own, ear)
  /** Every story has its own گرگ. */
  const keyOf = (character: string, made: Project = story.project) => `${made.id}/${character}`
  const offersOf = (character: string, made?: Project) => previews.value[keyOf(character, made)] ?? []
  const setOffers = (character: string, made: Project, offers: Offer[]) => (previews.value = { ...previews.value, [keyOf(character, made)]: offers })
  /** The words that the character's voice was designed from; a ready voice has none of ours. */
  const designed = (character: string) => (story.project.studioVoices[character]?.name ? undefined : story.project.studioVoices[character]?.description)
  const describe = (character: string) => descriptions.value[keyOf(character)] ?? designed(character) ?? story.briefOf(character, 'neutral').description
  const describeAs = (character: string, words: string) => (descriptions.value[keyOf(character)] = words)
  /** What a new voice says: with every mood of the story its clips can be cut from it. */
  const linesOf = (character: string, moods: readonly Mood[]) => auditionLines(moods, (mood) => story.briefOf(character, mood))
  /** What a voice costs that only acts the story itself and needs no clips. */
  const hiringCost = (character: string) => auditionText(linesOf(character, [])).length
  /** Every mood that the character speaks with in the story and has no clip of its own for; a ready voice of the program does not count. */
  const pending = (character: string): Mood[] =>
    story.moodsUsed(character).filter((mood) => !story.project.samples.some((s) => s.character === character && s.mood === mood && s.source !== 'bundled'))
  const clipCost = (character: string, moods: readonly Mood[]) => clipsCost(moods.map((mood) => story.briefOf(character, mood)))

  /** Nothing is spent before the user has seen how much. */
  async function agreed(question: string, cost: number, also = '', twice = true) {
    await account.refresh()
    const { left } = account
    return confirmed(question, 'بساز', `حدود ${fa(cost)} کاراکتر از اعتبارت کم می‌شود${also}${left === undefined ? '' : `؛ الان ${fa(left)} کاراکتر داری`}.${twice ? ' تکه‌ای که اشتباه خوانده شود یک بار دیگر ساخته و حساب می‌شود.' : ''}`)
  }

  async function attempt(what: string, work: () => Promise<void>) {
    busy.value = what
    error.value = note.value = ''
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

  /** What a voice is made from, as the open story says it now; the work itself takes longer than the user may stay. */
  interface Role {
    made: Project
    character: string
    description: string
  }
  const roleOf = (character: string): Role => ({ made: story.project, character, description: describe(character) })

  async function design({ made, character, description }: Role, lines: AuditionLine[]) {
    const offered = (await casting().audition(description, lines)).map((preview) => ({ ...preview, lines }))
    setOffers(character, made, offered)
    await troupe.archivePreviews(character, offered)
  }

  async function hire({ made, character, description }: Role, preview: VoicePreview) {
    const voice = await casting().hire(character, description, preview)
    setOffers(character, made, [])
    await story.setStudioVoice(character, voice, made)
  }

  /** The first voice that is offered, for a character without one. */
  async function hireFirst(character: string) {
    const role = roleOf(character)
    if (role.made.studioVoices[character]) return
    // Voices that were offered are paid for, also when keeping one failed.
    if (!offersOf(character).length) await design(role, linesOf(character, []))
    const first = offersOf(character, role.made)[0]
    if (!first) throw new Error(`ElevenLabs صدایی برای «${character}» نساخت`)
    await hire(role, first)
  }

  async function record(made: Project, character: string, briefs: readonly (readonly [Mood, VoiceBrief])[]) {
    const voice = made.studioVoices[character]
    if (!voice) throw new Error(`برای «${character}» هنوز صدایی انتخاب نشده است`)
    for (const [mood, brief] of briefs) {
      busy.value = `ضبط صدای ${character}`
      const { sample, spares } = await casting(await voiceEar()).record(character, mood, voice, brief, clipOf(story.owner(made), character, 'neutral')?.audio)
      await story.addSample(sample, undefined, made)
      await troupe.archive(sample, spares, made)
    }
  }

  const recordMoods = async (character: string, moods: readonly Mood[], question: string) => {
    const { project } = story
    const briefs = moods.map((mood) => [mood, story.briefOf(character, mood)] as const)
    if (await agreed(question, clipCost(character, moods))) await attempt(`ضبط صدای ${character}`, () => record(project, character, briefs))
  }

  return {
    busy, error, note, offersOf, describe, describeAs, pending, hiringCost, agreed, hireFirst,
    async design(character: string) {
      const role = roleOf(character)
      const lines = linesOf(character, story.moodsUsed(character))
      const cost = auditionText(lines).length
      if (await agreed(`سه صدا برای «${character}» پیشنهاد شود؟`, cost, ' (یک بار، برای هر سه صدا با همهٔ لحن‌ها)', false)) await attempt(`ساخت سه صدا برای ${character}`, () => design(role, lines))
    },
    /** The clips are cut from what the voice said when it was offered, so choosing costs nothing more. */
    choose: (character: string, offer: Offer) =>
      attempt(`جدا کردن لحن‌های ${character}`, async () => {
        const role = roleOf(character)
        const clips = await casting().clipsOf(character, offer.audio, offer.lines)
        await hire(role, offer)
        // Clips of the voice before this one would make the character change its voice with its mood.
        await story.changeOf(role.made, ({ samples }) => ({ samples: [...samples.filter((s) => s.character !== character || !['elevenlabs', 'bundled'].includes(s.source)), ...clips] }))
        for (const clip of clips) await troupe.archive(clip, [], role.made)
        if (story.project.id !== role.made.id) return
        const left = pending(character)
        note.value = left.length ? `${clips.length ? `${fa(clips.length)} لحن از همین صدا جدا شد. ` : ''}این‌ها خوب جدا نشدند: ${left.map((mood) => MOODS[mood]).join('، ')}. با دکمهٔ پایین ساخته می‌شوند.` : `هر ${fa(clips.length)} لحن از همین صدا جدا شد، بدون هزینهٔ بیشتر. گوش بده و هر کدام خوب نبود، همان را دوباره بساز.`
      }),
    recordMood: (character: string, mood: Mood) => recordMoods(character, [mood], `نمونهٔ «${MOODS[mood]}» برای «${character}» ساخته شود؟`),
    recordPending: (character: string) => recordMoods(character, pending(character), `${fa(pending(character).length)} لحن برای «${character}» ساخته شود؟`),
  }
})
