<script setup lang="ts">
import { Check, Square } from '@lucide/vue'
import { ref } from 'vue'
import MakingStatus from '../components/MakingStatus.vue'
import ProgressLine from '../components/ProgressLine.vue'
import { useCasting } from '../stores/casting'
import { useProduction } from '../stores/production'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { STAGES, useNextStep } from './nextStep'

/** Where the work is, and the one button that brings it further. */
const next = useNextStep()
const production = useProduction()
const casting = useCasting()
const sound = useSound()
const story = useStory()
const failed = ref('')
async function renew() {
  failed.value = ''
  await story.renewReadyVoices(true).catch(() => (failed.value = 'صدای تازه باز نشد. اینترنت را نگاه کن و دوباره بزن.'))
}
</script>

<template>
  <div class="guide" role="region" aria-label="قدم بعدی">
    <ol v-if="next">
      <li v-for="(name, i) in STAGES" :key="name" :class="{ done: i < next.stage, now: i === next.stage }" :aria-current="i === next.stage ? 'step' : undefined"><span><Check v-if="i < next.stage" :size="14" stroke-width="3" aria-label="انجام شد" /></span>{{ name }}</li>
    </ol>
    <template v-if="production.running">
      <div class="status"><MakingStatus /></div>
      <button type="button" @click="production.stop()"><Square :size="18" aria-hidden="true" />نگه دار</button>
    </template>
    <p v-else-if="casting.busy" class="status" role="status">{{ casting.busy }}…</p>
    <ProgressLine v-else-if="sound.rendering" class="status" :share="sound.rendering.share" label="آماده‌کردن فایل" />
    <template v-else-if="next">
      <p class="status">{{ next.says }}</p>
      <button v-if="next.other" type="button" :title="next.other.title" @click="next.other.run()"><component :is="next.other.icon" :size="18" aria-hidden="true" />{{ next.other.action }}</button>
      <button type="button" class="primary" title="Ctrl + Enter" @click="next.run()"><component :is="next.icon" :size="20" aria-hidden="true" />{{ next.action }}</button>
    </template>
    <div v-if="story.fresherVoices.length && !production.running" class="fresher" role="status">
      <p>صدای آمادهٔ {{ story.fresherVoices.join('، ') }} در این نسخه تمیزتر شده است. اگر عوضش کنی، حرف‌هایشان دوباره ساخته می‌شود.</p>
      <button type="button" @click="renew">صدای تازه را بگیر</button>
      <button type="button" class="bare" @click="story.keepVoices()">همین خوب است</button>
      <p v-if="failed" class="warn" role="alert">{{ failed }}</p>
    </div>
    <p v-if="!production.running && (production.error || casting.error || sound.error)" class="warn" role="alert">{{ production.error || casting.error || sound.error }}</p>
  </div>
</template>

<style scoped>
.guide { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.6rem clamp(0.75rem, 1.5vw, 1.25rem); background: var(--surface); border-block-end: 1px solid var(--line); }
ol { display: flex; gap: 0.25rem 1rem; }
li { display: flex; align-items: center; gap: 0.35rem; color: var(--quiet); font-size: 0.875rem; }
li span { display: grid; place-items: center; inline-size: 1.1rem; block-size: 1.1rem; border: 2px solid currentColor; border-radius: 50%; }
.done { color: var(--good); }
.done span { background: var(--good); color: var(--surface); border-color: var(--good); }
.now { color: var(--text); font-weight: 800; }
.now span { border-color: var(--pumpkin); background: var(--pumpkin); }
.status { flex: 1 1 14rem; font-weight: 600; }
.fresher { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; }
.guide > .warn { flex-basis: 100%; }
@media (max-width: 47.99rem) { ol { inline-size: 100%; justify-content: space-between; } }
</style>
