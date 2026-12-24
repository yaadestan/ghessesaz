<script setup lang="ts">
import { Download, Hammer, Square } from '@lucide/vue'
import { computed, shallowRef, watch } from 'vue'
import { mixProject } from '@/application/project'
import { seconds, type Samples } from '@/domain/audio/signal'
import { mp3, wav } from '@/infrastructure/audio/codec'
import { fa } from '../digits'
import { confirmed } from '../ask'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import ProgressLine from '../components/ProgressLine.vue'
import SegmentRow from '../components/SegmentRow.vue'
import { fitsInBrowser, type SpeechPlace } from '../services'
import StudioKey from '../components/StudioKey.vue'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'

const story = useStory()
const production = useProduction()
const settings = useSettings()

const mixed = shallowRef<Samples>()
const complete = computed(() => story.segments.length > 0 && !production.remaining.length)
watch(() => [complete.value, story.chosen, production.running], () => (mixed.value = complete.value && !production.running ? mixProject(story.project) : undefined), { immediate: true })

const length = computed(() => {
  const total = Math.round(mixed.value ? seconds(mixed.value) : 0)
  return `${fa(Math.floor(total / 60))}:${fa(total % 60, 2)}`
})

type Place = SpeechPlace | 'elevenlabs'
const place = computed<Place>({
  get: () => (production.paid ? 'elevenlabs' : settings.speechPlace),
  set: (chosen) => {
    if (chosen !== 'elevenlabs') settings.speechPlace = chosen
    void story.performBy(chosen === 'elevenlabs' ? chosen : 'pokka')
  },
})

async function make() {
  if (production.paid) {
    const left = await production.creditLeft()
    const detail = `حدود ${fa(production.costOfRest)} کاراکتر از اعتبارت کم می‌شود${left === undefined ? '' : `؛ الان ${fa(left)} کاراکتر داری`}. تکه‌ای که اشتباه خوانده شود یک بار دیگر ساخته و حساب می‌شود.`
    if (!(await confirmed('قصه را با ElevenLabs بسازم؟', 'بساز', detail))) return
  }
  await production.makeAll()
}

function download(blob: Blob, extension: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${story.project.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'story'}.${extension}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
</script>

<template>
  <div class="step">
    <div v-if="mixed" class="premiere">
      <PlayButton id="story" :sound="mixed" label="شنیدن کل قصه" />
      <div><h2>{{ story.project.title }}</h2><p>{{ length }} دقیقه، آمادهٔ شنیدن</p></div>
      <button class="primary" type="button" @click="download(mp3(mixed), 'mp3')"><Download :size="20" aria-hidden="true" />دانلود MP3</button>
      <button type="button" @click="download(wav(mixed), 'wav')">WAV</button>
    </div>
    <div v-else class="heading">
      <h2>{{ production.running ? 'کدو راه افتاد…' : 'همه‌چیز آمادهٔ ساخت است' }}</h2>
      <p>از هر جمله چند برداشت ساخته می‌شود. TinyASR به همه گوش می‌دهد و برداشتی می‌ماند که درست خوانده شده و با بقیهٔ حرف‌های همان نقش هم‌پرده است.</p>
    </div>
    <div class="options">
      <fieldset :disabled="production.running">
        <legend>چه کسی اجرا کند؟</legend>
        <label><input v-model="place" type="radio" value="browser" /> Pokka در همین مرورگر (رایگان، بار اول ۴۹۰ مگابایت دانلود)</label>
        <label><input v-model="place" type="radio" value="engine" :disabled="!settings.engineFound" /> Pokka روی کامپیوتر {{ settings.engineFound ? '(رایگان، روشن است)' : '(روشن نیست)' }}</label>
        <label><input v-model="place" type="radio" value="elevenlabs" /> ElevenLabs، کل قصه (با کلید و اعتبار خودت)</label>
      </fieldset>
      <fieldset v-if="!production.paid" :disabled="production.running">
        <legend>چقدر وسواس؟</legend>
        <label><input v-model="settings.care" type="radio" value="quick" /> سریع، ۲ برداشت از هر جمله</label>
        <label><input v-model="settings.care" type="radio" value="careful" /> دقیق، ۴ برداشت و صدای یکدست‌تر</label>
      </fieldset>
    </div>
    <template v-if="production.paid">
      <StudioKey />
      <p>ElevenLabs برای هر نقش صدایی تازه از روی توصیفش می‌سازد و حرف‌ها را با لحن خودشان اجرا می‌کند. نمونهٔ صدای قدم قبل لازم نیست. برداشت‌های Pokka هم سر جایشان می‌مانند.</p>
    </template>
    <p v-else-if="place === 'browser' && !fitsInBrowser()" class="notice">ساختن در مرورگر حدود یک گیگابایت حافظهٔ آزاد می‌خواهد و گوشی‌ها و تبلت‌ها معمولاً صفحه را می‌بندند. قصه را روی کامپیوتر بساز؛ شنیدن و ویرایش متن این‌جا هم کار می‌کند.</p>

    <div v-if="production.running || production.remaining.length" class="actions">
      <button v-if="production.running" type="button" @click="production.stop()"><Square :size="18" aria-hidden="true" />نگه دار</button>
      <button v-else class="primary" type="button" :disabled="Boolean(production.missing)" @click="make">
        <Hammer :size="20" aria-hidden="true" />{{ production.share ? `${fa(production.remaining.length)} تکهٔ باقی‌مانده را بساز` : 'قصه را بساز' }}
      </button>
      <span v-if="production.missing" class="quiet">{{ production.missing }}</span>
    </div>
    <ProgressLine v-if="production.loading" :share="production.loading.share" :label="`آماده‌کردن ${production.loading.what}`" />
    <ProgressLine v-else-if="production.running" :share="production.done / production.total" :label="`${fa(production.done)} از ${fa(production.total)} تکه${production.minutesLeft ? `، حدود ${fa(production.minutesLeft)} دقیقه مانده` : ''}`" />
    <p v-if="production.error" class="warn" role="alert">{{ production.error }}</p>

    <ol class="segments"><SegmentRow v-for="segment in story.segments" :key="segment.id" :segment="segment" :ink="inkOf(segment.speaker, story.characters)" /></ol>
  </div>
</template>

<style scoped>
.premiere { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; padding: 1.5rem; border-radius: 1rem; background: var(--saffron); }
.premiere > div { flex: 1 1 12rem; }
.premiere .primary { background: var(--ink); border-color: var(--ink); color: #fff; }
.options { display: flex; flex-wrap: wrap; gap: 1rem 3rem; }
fieldset { border: 0; display: grid; gap: 0.25rem; }
.segments { background: var(--sheet); border-radius: 1rem; overflow: hidden; }
</style>
