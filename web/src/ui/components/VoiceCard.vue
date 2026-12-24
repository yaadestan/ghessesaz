<script setup lang="ts">
import { AudioLines, FileUp, Mic, Square, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import { newSample } from '@/application/castVoices'
import { briefFor, readable } from '@/domain/casting/voiceBrief'
import { STOCK_VOICES, type StockVoice } from '@/domain/casting/stockVoices'
import { problemsOf, type SampleProblem, type SampleSource } from '@/domain/casting/voiceSample'
import { MOODS, type Mood } from '@/domain/story/mood'
import { decode } from '@/infrastructure/audio/codec'
import { Microphone } from '@/infrastructure/audio/microphone'
import { fa } from '../digits'
import { useCasting } from '../stores/casting'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import { MOOD_ICONS } from '../moodIcons'
import CopyButton from './CopyButton.vue'
import PlayButton from './PlayButton.vue'

const props = defineProps<{ character: string; ink?: string }>()
const story = useStory()
const casting = useCasting()
const settings = useSettings()

const PROBLEMS: Record<SampleProblem, string> = {
  short: 'کوتاه است؛ دست‌کم ۳ ثانیه بهتر است',
  noisy: 'نویز یا پژواک دارد و در قصه هم شنیده می‌شود',
  hiss: 'خش‌خش یکنواخت دارد',
}
const SOURCES: Record<SampleSource, string> = { recorded: 'ضبط خودت', uploaded: 'فایل خودت', elevenlabs: 'ElevenLabs', bundled: 'صدای آمادهٔ برنامه' }

const recording = ref<{ mood: Mood; microphone: Microphone }>()
const problem = ref('')

const rows = computed(() =>
  story.moodsNeeded(props.character).map((mood) => {
    const sample = story.project.samples.find((s) => s.character === props.character && s.mood === mood)
    return { mood, sample, brief: briefFor(props.character, mood), problems: sample ? problemsOf(sample.audio) : [] }
  }),
)

async function guard(work: () => Promise<unknown>) {
  problem.value = ''
  try {
    await work()
  } catch (error) {
    problem.value = error instanceof DOMException && error.name === 'NotAllowedError' ? 'مرورگر اجازهٔ میکروفون نداد.' : error instanceof Error ? error.message : String(error)
  }
}
const record = (mood: Mood) =>
  guard(async () => {
    if (recording.value) {
      const { microphone, mood: recorded } = recording.value
      recording.value = undefined
      await story.addSample(newSample(props.character, recorded, 'recorded', await microphone.stop()))
    } else recording.value = { mood, microphone: await Microphone.start() }
  })
const upload = (mood: Mood, event: Event) =>
  guard(async () => {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (file) await story.addSample(newSample(props.character, mood, 'uploaded', await decode(await file.arrayBuffer())))
  })
const takeStock = (event: Event) => {
  const select = event.target as HTMLSelectElement
  const voice = select.value as StockVoice
  select.value = ''
  return guard(() => story.giveStockVoice(props.character, voice))
}
</script>

<template>
  <article :style="{ '--voice': ink }">
    <h3>{{ character }}</h3>
    <ul>
      <li v-for="{ mood, sample, brief, problems } in rows" :key="mood">
        <PlayButton v-if="sample" :id="sample.id" :sound="sample.audio" :label="`شنیدن صدای ${MOODS[mood]} ${character}`" />
        <span v-else class="empty" aria-hidden="true"><AudioLines :size="20" /></span>
        <div class="what">
          <p><component :is="MOOD_ICONS[mood]" :size="18" aria-hidden="true" /><strong>{{ MOODS[mood] }}</strong> <span class="quiet">{{ sample ? SOURCES[sample.source] : mood === 'neutral' ? 'لازم است' : 'اختیاری؛ بدون آن همان صدای معمولی به کار می‌رود' }}</span>
            <button v-if="sample" type="button" class="bare" :aria-label="`حذف صدای ${MOODS[mood]}`" title="حذف" @click="story.removeSample(sample.id)"><Trash2 :size="18" aria-hidden="true" /></button>
          </p>
          <p v-for="p in problems" :key="p" class="warn">{{ PROBLEMS[p] }}</p>
          <p class="line">بخوان: «{{ readable(brief.script) }}»</p>
          <div class="actions">
            <button type="button" :class="{ live: recording?.mood === mood }" :disabled="Boolean(recording) && recording?.mood !== mood" @click="record(mood)">
              <component :is="recording?.mood === mood ? Square : Mic" :size="18" aria-hidden="true" />{{ recording?.mood === mood ? 'پایان ضبط' : 'ضبط کن' }}
            </button>
            <label class="button"><FileUp :size="18" aria-hidden="true" />فایل صدا<input type="file" accept="audio/*" @change="upload(mood, $event)" /></label>
            <select v-if="mood === 'neutral'" aria-label="صدای آماده" @change="takeStock">
              <option value="">صدای آماده…</option>
              <option v-for="(name, id) in STOCK_VOICES" :key="id" :value="id">{{ name }}</option>
            </select>
            <button v-if="settings.elevenLabsKey && story.project.studioVoices[character]" type="button" :disabled="Boolean(casting.busy)" @click="casting.recordMood(character, mood)">با ElevenLabs ({{ fa(brief.script.length) }} کاراکتر)</button>
          </div>
        </div>
      </li>
    </ul>

    <div v-if="settings.elevenLabsKey" class="actions">
      <button type="button" :disabled="Boolean(casting.busy)" @click="casting.design(character)">سه صدای پیشنهادی از ElevenLabs</button>
      <template v-for="(preview, i) in casting.previews[character]" :key="preview.id">
        <PlayButton :id="preview.id" :sound="preview.audio" :label="`شنیدن پیشنهاد ${fa(i + 1)}`" />
        <button type="button" :disabled="Boolean(casting.busy)" @click="casting.choose(character, preview)">این خوب است</button>
      </template>
    </div>

    <details>
      <summary>prompt ساخت این صدا در ElevenLabs یا هر سرویس دیگر</summary>
      <div class="brief">
        <label>توصیف صدا (Voice Design)<textarea dir="ltr" rows="4" :value="casting.describe(character)" @change="casting.descriptions[character] = ($event.target as HTMLTextAreaElement).value" /></label>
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
article { display: grid; gap: 1rem; padding: 1.25rem; border-radius: 1rem; background: var(--sheet); border-block-start: 0.5rem solid var(--voice); }
h3 { color: var(--voice); font-size: 1.5rem; }
li { display: flex; gap: 1rem; padding-block: 0.75rem; }
li + li { border-block-start: 1px solid var(--line); }
.empty { flex: none; display: grid; place-items: center; inline-size: 2.75rem; block-size: 2.75rem; border-radius: 50%; border: 2px dashed var(--line); color: var(--quiet); }
.what { display: grid; gap: 0.4rem; min-inline-size: 0; }
.what > p:first-child { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.4rem; }
.bare { margin-inline-start: auto; }
.what { flex: 1; }
.live { background: var(--pomegranate); border-color: var(--pomegranate); color: #fff; animation: live 1s ease-in-out infinite alternate; }
.live:hover:not(:disabled) { background: var(--ink); }
@keyframes live { to { box-shadow: 0 0 0 0.4rem rgb(179 32 95 / 0.25); } }
@media (prefers-reduced-motion: reduce) { .live { animation: none; } }
.brief { display: grid; gap: 0.75rem; justify-items: start; }
.brief label { inline-size: 100%; }
</style>
