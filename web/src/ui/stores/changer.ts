import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { samePerson } from '@/application/improveLines'
import { VoiceGone } from '@/application/ports'
import { seconds, trim, type Samples } from '@/domain/audio/signal'
import { changerCost, LONGEST_CHANGE } from '@/domain/production/improve'
import type { Segment } from '@/domain/production/segment'
import { isSound, type Take } from '@/domain/production/take'
import { decode } from '@/infrastructure/audio/codec'
import { Microphone } from '@/infrastructure/audio/microphone'
import { changedTake, recognizer } from '../services'
import { useAccount } from './account'
import { useImprove } from './improve'
import { useSettings } from './settings'
import { useStory } from './story'

const SHORTEST = 0.3 // seconds

/** The user says a line with the acting they want, and it comes out in the character's voice as a take of that line. */
export const useChanger = defineStore('changer', () => {
  const story = useStory()
  const settings = useSettings()
  const improve = useImprove()
  const account = useAccount()
  /** The id of the segment; nothing while the dialog is closed. */
  const subject = ref('')
  const segment = computed(() => story.segments.find(({ id }) => id === subject.value))
  const recording = shallowRef<Samples>()
  const clean = ref(false)
  const busy = ref('')
  const error = ref('')
  const made = shallowRef<Take[]>([])
  let microphone: Microphone | undefined
  const listening = ref(false)

  const cost = computed(() => (recording.value ? changerCost(seconds(recording.value)) : 0))
  /** The voice that the line would get: a kept one, a copy of a clip, or none yet. */
  const voice = computed(() => {
    const now = segment.value
    if (!now) return undefined
    if (story.project.performer === 'pokka') return samePerson(story.project, now.speaker)
    const hired = story.project.studioVoices[now.speaker]?.id
    return hired ? { hired } : undefined
  })
  const copied = computed(() => Boolean(voice.value && 'copyOf' in voice.value && ['recorded', 'uploaded', 'library'].includes(voice.value.copyOf.source)))

  function take(sound: Samples) {
    const heard = trim(sound)
    error.value = ''
    if (seconds(heard) < SHORTEST) error.value = 'صدایی نشنیدم. دوباره بگو.'
    else if (seconds(heard) > LONGEST_CHANGE) error.value = 'بیشتر از پنج دقیقه نمی‌شود.'
    else recording.value = heard
  }

  function show(wanted: Segment, sound?: Samples) {
    if (busy.value) return
    subject.value = wanted.id
    recording.value = sound
    made.value = []
    error.value = ''
  }

  async function stopListening() {
    const open = microphone
    microphone = undefined
    listening.value = false
    return open?.stop()
  }
  async function record() {
    try {
      if (microphone) {
        const sound = await stopListening()
        if (sound) take(sound)
      } else {
        microphone = await Microphone.start()
        listening.value = true
      }
    } catch {
      microphone = undefined
      listening.value = false
      error.value = 'به میکروفون دسترسی ندارم. در نوار آدرس مرورگر اجازه‌اش را بده.'
    }
  }
  async function bring(file: File) {
    try {
      take(await decode(await file.arrayBuffer()))
    } catch {
      error.value = 'این فایل صدا باز نشد. MP3 یا WAV بیاور.'
    }
  }

  async function run() {
    const [now, said] = [segment.value, recording.value]
    if (!now || !said || !voice.value || busy.value) return
    error.value = ''
    const { id } = story.project
    try {
      busy.value = 'آماده کردن تشخیص گفتار'
      await recognizer().prepare((_, size) => (busy.value = `آماده‌کردن تشخیص گفتار: ${size}`))
      const make = async () => {
        const character = story.project.performer === 'pokka' ? await improve.voiceFor(now.speaker) : { id: story.project.studioVoices[now.speaker]!.id, forget: undefined }
        busy.value = 'ElevenLabs دارد صدا را عوض می‌کند'
        return changedTake(settings.elevenLabsKey, story.project, now, character.id, said, clean.value).catch(async (problem: unknown) => {
          if (!(problem instanceof VoiceGone) || !character.forget) throw problem
          await character.forget()
          return changedTake(settings.elevenLabsKey, story.project, now, (await improve.voiceFor(now.speaker)).id, said, clean.value)
        })
      }
      const fresh = await make()
      if (story.project.id !== id) return
      await story.setTakes(now.id, [...(story.project.takes[now.id] ?? []), fresh])
      await story.pin(now.id, fresh.seed)
      made.value = [...made.value, fresh]
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    } finally {
      busy.value = ''
      void account.refresh()
    }
  }

  async function close() {
    subject.value = ''
    await stopListening()
  }

  return { subject, segment, recording, clean, busy, error, made, listening, cost, voice, copied, show, record, bring, run, close, isSound }
})
