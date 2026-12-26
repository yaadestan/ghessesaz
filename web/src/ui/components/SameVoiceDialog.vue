<script setup lang="ts">
import { Check, FileUp, RefreshCw, Sparkles, X } from '@lucide/vue'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { directed } from '@/domain/casting/voiceBrief'
import { problemsOf, type VoiceSample } from '@/domain/casting/voiceSample'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import type { Samples } from '@/domain/audio/signal'
import { seconds } from '@/domain/audio/signal'
import { sampleFor } from '@/domain/casting/casting'
import { decode } from '@/infrastructure/audio/codec'
import { fa } from '../digits'
import { keepEnter } from '../enter'
import { MOOD_ICONS } from '../moodIcons'
import { useProduction } from '../stores/production'
import { useSameVoice } from '../stores/sameVoice'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import AccountCredit from './AccountCredit.vue'
import PlayButton from './PlayButton.vue'
import StudioKey from './StudioKey.vue'

/** From one voice to the same voice in another mood, in one place: what it says, the price, and what came out beside the original. */
const LEAST = 10 // seconds that ElevenLabs asks for
const voice = useSameVoice()
const settings = useSettings()
const story = useStory()
const production = useProduction()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const text = ref('')
const allowed = ref(false)
const longer = shallowRef<{ name: string; sound: Samples }>()
const problem = ref('')

watch(() => voice.subject, async (now, before) => {
  if (!now) return dialog.value?.close()
  if (now.character !== before?.character) {
    longer.value = undefined
    allowed.value = false
  }
  text.value = voice.line(now.character, now.mood)
  problem.value = ''
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})

const moods = MOOD_IDS.filter((mood) => mood !== 'neutral')
const has = (mood: Mood) => story.project.samples.some((sample) => sample.character === voice.subject?.character && sample.mood === mood)
/** The voices that come with the program and those of ElevenLabs belong to nobody. */
const synthetic = computed(() => !longer.value && (voice.original?.source === 'bundled' || voice.original?.source === 'elevenlabs'))
const cost = computed(() => (voice.subject ? directed(text.value, voice.subject.mood).script.length : 0))
const ready = computed(() => Boolean(settings.elevenLabsKey.trim() && text.value.trim() && (synthetic.value || allowed.value) && !voice.busy))

async function bring(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  problem.value = ''
  try {
    const sound = await decode(await file.arrayBuffer())
    if (seconds(sound) < LEAST) problem.value = `این ضبط ${fa(Math.round(seconds(sound)))} ثانیه است؛ دست‌کم ${fa(LEAST)} ثانیه لازم است و یک دقیقه عالی است.`
    else longer.value = { name: file.name, sound }
  } catch {
    problem.value = 'این فایل صدا باز نشد. MP3 یا WAV بیاور.'
  }
}

/** The lines that would be spoken from the new clip: those of its mood, and of a mood that borrows it. */
const lines = computed(() => {
  const now = voice.subject
  if (!now || !voice.original) return []
  const samples = [...story.project.samples.filter((s) => s.character !== now.character || s.mood !== now.mood), { ...voice.original, id: 'new', mood: now.mood }]
  return story.segments.filter(({ speaker, mood }) => speaker === now.character && sampleFor(samples, speaker, mood)?.id === 'new')
})
async function accept(offer: VoiceSample, remake = false) {
  const segments = lines.value
  await voice.accept(offer)
  if (remake) await production.makeSome(() => segments)
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="same-voice" @cancel.prevent="voice.close()">
    <form v-if="voice.subject" @submit.prevent="voice.make(text, longer?.sound)" @keydown.enter="keepEnter">
      <header><h2 id="same-voice">همین صدا، با لحن دیگر</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="voice.close()"><X :size="20" aria-hidden="true" /></button></header>
      <div v-if="voice.original" class="row"><PlayButton :id="voice.original.id" :sound="voice.original.audio" label="شنیدن صدای الان" /><p><b>{{ voice.subject.character }}</b><br /><span class="quiet">ElevenLabs همین صدا را با لحن تازه بازی می‌کند و Pokka از روی آن حرف می‌زند.</span></p></div>
      <p v-else class="warn">اول یک نمونهٔ معمولی برای این نقش بگذار.</p>

      <fieldset :disabled="Boolean(voice.busy)">
        <legend>کدام لحن؟</legend>
        <div class="moods"><button v-for="mood in moods" :key="mood" type="button" class="choice" :aria-pressed="voice.subject.mood === mood" @click="voice.open(voice.subject.character, mood)"><component :is="MOOD_ICONS[mood]" :size="18" aria-hidden="true" />{{ MOODS[mood] }}<Check v-if="has(mood)" :size="16" aria-label="نمونه دارد" /></button></div>
      </fieldset>

      <label class="text">چه بگوید؟ حدود چهار ثانیه، با همان حس<textarea v-model="text" rows="2" maxlength="160" /></label>

      <StudioKey v-if="!settings.elevenLabsKey.trim()" />
      <AccountCredit v-else />
      <template v-if="voice.original && !voice.hired">
        <div class="actions">
          <label class="button"><FileUp :size="18" aria-hidden="true" />{{ longer ? longer.name : 'ضبط بلندتری از همین صدا دارم' }}<input type="file" accept="audio/*" @change="bring" /></label>
          <button v-if="longer" type="button" class="bare" @click="longer = undefined">نمی‌خواهم</button>
          <span v-else class="quiet">اختیاری؛ یک دقیقه ضبط تمیز، شباهت را بیشتر می‌کند.</span>
        </div>
        <label v-if="!synthetic" class="allowed"><input v-model="allowed" type="checkbox" /> این صدای خودم است، یا صاحبش اجازه داده کپی شود.</label>
      </template>

      <ul v-if="voice.offers.length" aria-label="ساخته‌شده‌ها">
        <li v-for="(offer, i) in voice.offers" :key="offer.id">
          <PlayButton :id="offer.id" :sound="offer.audio" :label="`شنیدن پیشنهاد ${fa(i + 1)}`" />
          <span class="name">پیشنهاد {{ fa(i + 1) }}<small v-if="problemsOf(offer.audio).includes('noisy')" class="warn"> نویز دارد</small></span>
          <button type="button" @click="accept(offer)">همین خوب است</button>
          <button v-if="lines.length && !production.paid" type="button" class="primary" @click="accept(offer, true)">و {{ fa(lines.length) }} جمله‌اش را بساز</button>
        </li>
      </ul>

      <p v-if="voice.busy" role="status">{{ voice.busy }}…</p>
      <p v-if="problem || voice.error" class="warn" role="alert">{{ problem || voice.error }}</p>
      <div class="actions">
        <button type="submit" :class="{ primary: !voice.offers.length }" :disabled="!ready || !voice.original"><component :is="voice.offers.length ? RefreshCw : Sparkles" :size="18" aria-hidden="true" />{{ voice.offers.length ? 'یکی دیگر بساز' : `نمونهٔ «${MOODS[voice.subject.mood]}» بساز` }}</button>
        <span class="quiet">حدود {{ fa(cost) }} کاراکتر از اعتبارت؛ اگر بد خوانده شود یک بار دیگر هم.</span>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(40rem, calc(100vw - 1.5rem)); max-block-size: calc(100dvh - 1.5rem); padding: 1.25rem 1.5rem 1.5rem; }
form { display: grid; gap: 1.1rem; }
header { display: flex; align-items: center; justify-content: space-between; }
fieldset { border: 0; min-inline-size: 0; }
.row, li { display: flex; align-items: center; gap: 0.75rem; }
.moods { display: flex; flex-wrap: wrap; gap: 0.35rem; padding-block-start: 0.4rem; }
.text { display: grid; gap: 0.3rem; font-weight: 800; }
.text textarea { font-weight: 400; }
.allowed { display: flex; align-items: center; gap: 0.5rem; }
.allowed input { inline-size: 1.2rem; min-block-size: 1.2rem; }
li { flex-wrap: wrap; padding: 0.5rem; border-radius: 0.6rem; background: var(--note); }
li + li { margin-block-start: 0.4rem; }
.name { flex: 1; }
</style>
