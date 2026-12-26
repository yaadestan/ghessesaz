<script setup lang="ts">
import { AudioLines, CircleCheck, Eraser, FileUp, LibraryBig, Mic, RefreshCw, Sparkles, Square, Trash2 } from '@lucide/vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { newSample } from '@/application/castVoices'
import { GENDERS, type Gender } from '@/domain/casting/gender'
import { readable } from '@/domain/casting/voiceBrief'
import { isStranger, problemsOf, type SampleProblem, type SampleSource, type VoiceSample } from '@/domain/casting/voiceSample'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { decode } from '@/infrastructure/audio/codec'
import { fa } from '../digits'
import { NO_MICROPHONE, useMicrophone } from '../microphone'
import { useCasting } from '../stores/casting'
import { useCleaner } from '../stores/cleaner'
import { useSameVoice } from '../stores/sameVoice'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import { useVoices } from '../stores/voices'
import { MOOD_ICONS } from '../moodIcons'
import CopyButton from './CopyButton.vue'
import KeptCharacter from './KeptCharacter.vue'
import { useMenus } from '../desk/useMenus'
import { likenessOf } from '../useLikeness'
import PlayButton from './PlayButton.vue'
import StudioClips from './StudioClips.vue'
import VoiceEffects from './VoiceEffects.vue'

const props = defineProps<{ character: string; ink?: string }>()
const story = useStory()
const casting = useCasting()
const settings = useSettings()
const sameVoice = useSameVoice()
const menus = useMenus()
const voices = useVoices()
const cleaner = useCleaner()

const PROBLEMS: Record<SampleProblem, string> = {
  short: 'کوتاه است؛ دست‌کم ۳ ثانیه بهتر است',
  noisy: 'نویز یا پژواک دارد و در قصه هم شنیده می‌شود',
  hiss: 'خش‌خش یکنواخت دارد',
}
const SOURCES: Record<SampleSource, string> = { recorded: 'ضبط خودت', uploaded: 'فایل خودت', elevenlabs: 'ElevenLabs', bundled: 'صدای آمادهٔ برنامه', library: 'از کتابخانه' }

/** Only a recording of the real world has noise to take away. */
const REAL: readonly SampleSource[] = ['recorded', 'uploaded', 'library']
const clean = (sample: VoiceSample) =>
  cleaner.open({
    title: `صدای «${MOODS[sample.mood]}» ${props.character}`,
    sound: sample.audio,
    note: 'با «برگرداندن» (Ctrl+Z) همان قبلی برمی‌گردد.',
    keep: (sound) => story.addSample(newSample(props.character, sample.mood, sample.source, sound)),
  })

const { listening, ...microphone } = useMicrophone()
const reading = ref<Mood>()
/** The mood that is being recorded. */
const recording = computed(() => (listening.value ? reading.value : undefined))
// The card goes when another character is chosen, and its button to stop goes with it.
onBeforeUnmount(microphone.drop)
const problem = ref('')

/** Moods the user opened a row for, besides those the story needs. */
const opened = ref<Mood[]>([])
const sampleOf = (mood: Mood) => story.project.samples.find((s) => s.character === props.character && s.mood === mood)
const shown = computed(() => {
  const needed = story.moodsUsed(props.character)
  return MOOD_IDS.filter((mood) => needed.includes(mood) || opened.value.includes(mood) || sampleOf(mood))
})
const others = computed(() => MOOD_IDS.filter((mood) => !shown.value.includes(mood)))
const rows = computed(() => {
  const calm = sampleOf('neutral')
  return shown.value.map((mood) => {
    const sample = sampleOf(mood)
    return { mood, sample, brief: story.briefOf(props.character, mood), problems: sample ? problemsOf(sample.audio) : [], stranger: Boolean(sample && mood !== 'neutral' && calm && isStranger({ audio: sample.audio, likeness: likenessOf(sample.audio, calm.audio) }, calm.audio)) }
  })
})
const open = (event: Event) => {
  const select = event.target as HTMLSelectElement
  opened.value.push(select.value as Mood)
  select.value = ''
}

async function guard(work: () => Promise<unknown>) {
  problem.value = ''
  try {
    await work()
  } catch (error) {
    problem.value = error instanceof DOMException && error.name === 'NotAllowedError' ? NO_MICROPHONE : error instanceof Error ? error.message : String(error)
  }
}
const record = (mood: Mood) =>
  guard(async () => {
    const [recorded, character, { project }] = [recording.value, props.character, story]
    if (!recorded) {
      reading.value = mood
      return microphone.start()
    }
    const sound = await microphone.stop()
    if (sound) await story.addSample(newSample(character, recorded, 'recorded', sound), undefined, project)
  })
const upload = (mood: Mood, event: Event) =>
  guard(async () => {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = '' // the same file can be chosen again
    const [character, { project }] = [props.character, story]
    if (!file) return
    const sound = await decode(await file.arrayBuffer()).catch(() => Promise.reject(new Error('این فایل صدا باز نشد. MP3 یا WAV بیاور.')))
    await story.addSample(newSample(character, mood, 'uploaded', sound), undefined, project)
  })
const gender = computed(() => story.genderOf(props.character))
const wrong = computed(() => story.wrongGender(props.character))
const fromLibrary = (mood: Mood) => menus.voiceFromLibrary(props.character, mood)
</script>

<template>
  <article :style="{ '--voice': ink }">
    <h2>{{ character }}</h2>
    <fieldset class="gender">
      <legend>صدای این نقش</legend>
      <label v-for="(name, id) in GENDERS" :key="id"><input type="radio" :name="`gender-${character}`" :checked="gender === id" @change="guard(() => story.setGender(character, id as Gender))" /> {{ name }}</label>
      <span v-if="!story.project.genders?.[character]" class="quiet">{{ gender ? 'حدس برنامه؛ اگر اشتباه است عوضش کن' : 'از اسمش معلوم نیست؛ اگر مهم است انتخاب کن' }}</span>
    </fieldset>
    <div v-if="wrong && gender" class="warn wrong" role="status">
      <p>این نقش {{ GENDERS[gender] }} است، ولی صدایش به {{ GENDERS[wrong] }} می‌خورد.</p>
      <button type="button" @click="guard(() => story.castReady(character))">صدای آمادهٔ {{ GENDERS[gender] }} بگذار</button>
    </div>
    <KeptCharacter :character="character" />
    <p v-if="story.project.studioVoices[character]?.name" class="quiet">صدای ElevenLabs: <bdi>{{ story.project.studioVoices[character]!.name }}</bdi></p>
    <button type="button" class="more" @click="voices.open(character)"><AudioLines :size="18" aria-hidden="true" />صدای آماده از ElevenLabs…</button>
    <ul>
      <li v-for="{ mood, sample, brief, problems, stranger } in rows" :key="mood">
        <PlayButton v-if="sample" :id="sample.id" :sound="sample.audio" :label="`شنیدن صدای ${MOODS[mood]} ${character}`" />
        <span v-else class="empty" aria-hidden="true"><AudioLines :size="20" /></span>
        <div class="what">
          <p><component :is="MOOD_ICONS[mood]" :size="18" aria-hidden="true" /><strong>{{ MOODS[mood] }}</strong> <span v-if="sample" class="made"><CircleCheck :size="16" aria-hidden="true" />آماده، {{ SOURCES[sample.source] }}</span><span v-else class="quiet">{{ mood === 'neutral' ? 'لازم است' : 'اختیاری؛ بدون آن نزدیک‌ترین لحن به کار می‌رود' }}</span>
            <button v-if="sample" type="button" class="bare" :aria-label="`حذف صدای ${MOODS[mood]}`" title="حذف" @click="story.removeSample(sample.id)"><Trash2 :size="18" aria-hidden="true" /></button>
          </p>
          <p v-for="p in problems" :key="p" class="warn">{{ PROBLEMS[p] }}</p>
          <p v-if="stranger" class="warn">صدایش با نمونهٔ «معمولی» زیاد فرق دارد و شاید کس دیگری به گوش برسد. هر دو را گوش بده؛ اگر فرق داشت، دوباره بسازش.</p>
          <p class="line">بخوان: «{{ readable(brief.script) }}»</p>
          <div class="actions">
            <button type="button" :class="{ live: recording === mood }" :disabled="Boolean(recording) && recording !== mood" @click="record(mood)">
              <component :is="recording === mood ? Square : Mic" :size="18" aria-hidden="true" />{{ recording === mood ? 'پایان ضبط' : 'ضبط کن' }}
            </button>
            <label class="button"><FileUp :size="18" aria-hidden="true" />فایل صدا<input type="file" accept="audio/*" @change="upload(mood, $event)" /></label>
            <button type="button" @click="fromLibrary(mood)"><LibraryBig :size="18" aria-hidden="true" />از کتابخانه</button>
            <button v-if="sample && REAL.includes(sample.source)" type="button" @click="clean(sample)"><Eraser :size="18" aria-hidden="true" />پاک کردن نویز و آهنگ</button>
            <button v-if="mood !== 'neutral' && sampleOf('neutral')" type="button" :class="{ same: !sample }" @click="sameVoice.open(character, mood)"><component :is="sample ? RefreshCw : Sparkles" :size="18" aria-hidden="true" />{{ sample ? 'دوباره بساز' : 'با همین صدا بساز' }}</button>
            <button v-else-if="mood === 'neutral' && settings.elevenLabsKey && story.project.studioVoices[character]" type="button" :disabled="Boolean(casting.busy)" @click="casting.recordMood(character, mood)"><component :is="sample ? RefreshCw : Sparkles" :size="18" aria-hidden="true" />{{ sample ? 'دوباره بساز' : 'با ElevenLabs' }} ({{ fa(brief.script.length) }} کاراکتر)</button>
          </div>
        </div>
      </li>
    </ul>
    <button v-if="sampleOf('neutral')" type="button" class="more same" @click="sameVoice.open(character, 'excited')"><Sparkles :size="18" aria-hidden="true" />همین صدا با لحن دیگر…</button>
    <select v-if="others.length" class="more" :aria-label="`نمونهٔ خودت با لحن دیگر برای ${character}`" @change="open">
      <option value="">ضبط یا فایل خودت با لحن دیگر…</option>
      <option v-for="mood in others" :key="mood" :value="mood">{{ MOODS[mood] }}</option>
    </select>

    <VoiceEffects :character="character" />
    <StudioClips :character="character" />

    <details>
      <summary>prompt ساخت این صدا در ElevenLabs یا هر سرویس دیگر</summary>
      <div class="brief">
        <p dir="ltr">{{ casting.describe(character) }}</p>
        <CopyButton :text="casting.describe(character)" label="کپی توصیف" />
        <template v-for="{ mood, brief } in rows" :key="mood">
          <p>{{ MOODS[mood] }}: مدل Eleven v4، Stability {{ Math.round(brief.stability * 100) }}<br /><code dir="auto">{{ brief.script }}</code></p>
          <CopyButton :text="brief.script" label="کپی متن" />
        </template>
      </div>
    </details>
    <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
  </article>
</template>

<style scoped>
article { display: grid; gap: 1rem; min-inline-size: 0; }
h2 { display: flex; align-items: center; gap: 0.6rem; color: light-dark(var(--voice), color-mix(in oklab, var(--voice) 45%, #fff)); font-size: 1.4rem; }
h2::before { content: ''; inline-size: 0.8rem; block-size: 0.8rem; border-radius: 50%; background: currentColor; }
li { display: flex; gap: 1rem; padding-block: 0.75rem; }
li + li { border-block-start: 1px solid var(--line); }
.gender { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 1rem; border: 0; padding: 0; }
.gender legend { float: inline-start; font-weight: 700; }
.gender label { display: inline-flex; align-items: center; gap: 0.35rem; min-block-size: 2.75rem; cursor: pointer; }
.wrong { display: grid; gap: 0.5rem; justify-items: start; }
.empty { flex: none; display: grid; place-items: center; inline-size: 2.75rem; block-size: 2.75rem; border-radius: 50%; border: 2px dashed var(--line); color: var(--quiet); }
.what { display: grid; gap: 0.4rem; min-inline-size: 0; }
.what > p:first-child { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.4rem; }
.made { display: inline-flex; align-items: center; gap: 0.25rem; color: var(--good); }
.bare { margin-inline-start: auto; }
.what { flex: 1; }
.more { justify-self: start; }
.live { background: var(--pomegranate); border-color: var(--pomegranate); color: #fff; animation: live 1s ease-in-out infinite alternate; }
.live:hover:not(:disabled) { background: var(--ink); color: #fff; }
@keyframes live { to { box-shadow: 0 0 0 0.4rem rgb(179 32 95 / 0.25); } }
@media (prefers-reduced-motion: reduce) { .live { animation: none; } }
.same { border-color: var(--pumpkin); font-weight: 700; }
.brief { display: grid; gap: 0.75rem; justify-items: start; }
</style>
