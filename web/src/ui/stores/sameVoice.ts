import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { recordingOf } from '@/application/castVoices'
import { VoiceGone } from '@/application/ports'
import type { Project } from '@/application/project'
import { sampleFor } from '@/domain/casting/casting'
import { directed, readable } from '@/domain/casting/voiceBrief'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import type { Mood } from '@/domain/story/mood'
import type { Samples } from '@/domain/audio/signal'
import { toInt16 } from '@/infrastructure/audio/codec'
import { recognizer, studioCasting } from '../services'
import { stored } from '../stored'
import { usePronunciation } from './pronunciation'
import { useSettings } from './settings'
import { useStory } from './story'
import { useTroupe } from './troupe'

const fingerprint = async (sound: Samples) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', toInt16(sound))).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** A clip in another mood by the voice that a character already has: ElevenLabs copies the voice and acts the mood, and Pokka speaks from the clip. */
export const useSameVoice = defineStore('sameVoice', () => {
  const settings = useSettings()
  const story = useStory()
  const troupe = useTroupe()
  const pronunciation = usePronunciation()
  /** What the dialog is about; nothing while it is closed. */
  const subject = shallowRef<{ character: string; mood: Mood; made: Project }>()
  const busy = ref('')
  const error = ref('')
  const offers = shallowRef<VoiceSample[]>([])
  /** The copies in the user's account, by the clip they were made from. A copy takes one of the few places there, so it is used again, in every story. */
  const copies = stored<Record<string, string>>('ghessesaz-copies', {})

  /** The voice as it is now: its calm clip. */
  const original = computed(() => subject.value && sampleFor(story.project.samples, subject.value.character, 'neutral'))
  /** The clip was made with a voice of the studio already. */
  const hired = computed(() => (original.value?.source === 'elevenlabs' && subject.value ? story.project.studioVoices[subject.value.character]?.id : undefined))

  function open(character: string, mood: Mood) {
    if (busy.value) return
    subject.value = { character, mood, made: story.project }
    offers.value = []
    error.value = ''
  }
  const line = (character: string, mood: Mood) => readable(story.briefOf(character, mood).script)

  const casting = () => studioCasting(settings.elevenLabsKey, pronunciation.own)
  /** The voice of the studio that is a copy of this clip; it is made the first time. */
  async function copyOf(clip: VoiceSample, longer?: Samples, onStep: (what: string) => void = (what) => (busy.value = what)): Promise<string> {
    const key = await fingerprint(clip.audio)
    if (copies.value[key] && !longer) return copies.value[key]
    onStep(longer ? 'فرستادن ضبط به ElevenLabs' : 'آماده کردن چند جمله با همین صدا، تا ElevenLabs آن را خوب بشناسد')
    const recording = longer ?? (await recordingOf(clip, Object.values(story.project.takes).flat(), (text) => pronunciation.say(text, [], clip)))
    onStep('ElevenLabs دارد صدا را یاد می‌گیرد')
    return (copies.value[key] = await casting().copy(clip.character, recording))
  }
  /** The user removed the copy from their account. */
  const forgetCopy = async (clip: VoiceSample) => void delete copies.value[await fingerprint(clip.audio)]

  /** One more offer. `longer` is a longer recording of the same voice, if the user has one. */
  async function make(text: string, longer?: Samples) {
    const [wanted, clip] = [subject.value, original.value]
    if (!wanted || !clip || busy.value) return
    error.value = ''
    const act = async () => {
      const id = hired.value ?? (await copyOf(clip, longer))
      busy.value = 'بازی کردن جمله'
      await recognizer().prepare(() => {})
      return casting().record(wanted.character, wanted.mood, { id }, directed(text, wanted.mood))
    }
    try {
      const { sample: offer, spares } = await act().catch(async (problem: unknown) => {
        // The user removed the copy from the account: it is made again.
        if (!(problem instanceof VoiceGone) || hired.value) throw problem
        await forgetCopy(clip)
        return act()
      })
      if (subject.value === wanted) offers.value = [...offers.value, offer]
      await troupe.archive(offer, spares, wanted.made)
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = ''
    }
  }

  async function accept(offer: VoiceSample) {
    const made = subject.value?.made ?? story.project
    await troupe.secure(offer.character, made)
    await story.addSample(offer, undefined, made)
    subject.value = undefined
  }

  return { subject, original, hired, busy, error, offers, open, close: () => (subject.value = undefined), line, make, accept, copyOf, forgetCopy }
})
