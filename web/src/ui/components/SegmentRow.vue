<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { computed } from 'vue'
import { actingCost } from '@/application/castVoices'
import { validTakes } from '@/application/project'
import { hertz } from '@/domain/audio/acoustics'
import type { Segment } from '@/domain/production/segment'
import { isSound } from '@/domain/production/take'
import { MOODS } from '@/domain/story/mood'
import { fa } from '../digits'
import { useProduction } from '../stores/production'
import { useStory } from '../stores/story'
import { MOOD_ICONS } from '../moodIcons'
import PlayButton from './PlayButton.vue'

const props = defineProps<{ segment: Segment; ink?: string }>()
const story = useStory()
const production = useProduction()

const take = computed(() => story.chosen.get(props.segment.id))
const takes = computed(() => validTakes(story.project, props.segment))
const describe = (seed: number) => {
  const { accuracy, traits } = takes.value.find((t) => t.seed === seed)!
  return `برداشت ${fa(seed)}، درستی ${fa(Math.round(accuracy * 100))}٪${traits.pitch ? `، ${fa(Math.round(hertz(traits.pitch)))} هرتز` : ''}`
}
function choose(event: Event) {
  const { value } = event.target as HTMLSelectElement
  void story.pin(props.segment.id, value ? Number(value) : undefined)
}
</script>

<template>
  <li :style="{ '--voice': ink }" :aria-busy="production.working === segment.id">
    <PlayButton v-if="take" :id="`${segment.id}#${take.seed}`" :sound="take.audio" :label="`شنیدن حرف ${segment.speaker}`" />
    <span v-else class="empty" aria-hidden="true" />
    <div class="words">
      <p class="who"><b>{{ segment.speaker }}</b><component :is="MOOD_ICONS[segment.mood]" :size="16" aria-hidden="true" /><span class="quiet">{{ MOODS[segment.mood] }}</span></p>
      <p>{{ segment.text }}</p>
      <p v-if="take && !isSound(take)" class="warn">شاید درست نگفته باشد؛ شنیدم: «{{ take.heard }}»</p>
    </div>
    <div v-if="takes.length" class="ways">
      <select :value="story.project.pins[segment.id] ?? ''" aria-label="انتخاب برداشت" @change="choose">
        <option value="">بهترین برداشت (خودکار)</option>
        <option v-for="{ seed } in takes" :key="seed" :value="seed">{{ describe(seed) }}</option>
      </select>
      <button type="button" :disabled="production.running" @click="production.again(segment)"><RefreshCw :size="18" aria-hidden="true" />دوباره بساز{{ production.paid ? ` (${fa(actingCost([segment]))} کاراکتر)` : '' }}</button>
    </div>
  </li>
</template>

<style scoped>
li { display: grid; grid-template-columns: auto 1fr auto; gap: 0.5rem 1rem; align-items: center; padding: 0.9rem 1.25rem; }
li + li { border-block-start: 1px solid var(--line); }
li[aria-busy='true'] { background: var(--saffron-pale); }
.empty { inline-size: 2.75rem; block-size: 2.75rem; border-radius: 50%; border: 2px dashed var(--line); }
li[aria-busy='true'] .empty { border-color: var(--pumpkin); animation: turn 2s linear infinite; }
@keyframes turn { to { rotate: 1turn; } }
@media (prefers-reduced-motion: reduce) { li[aria-busy='true'] .empty { animation: none; } }
.who { display: flex; align-items: center; gap: 0.4rem; }
b { color: var(--voice); }
.ways { display: grid; gap: 0.4rem; }
.ways select { max-inline-size: 12rem; }
@media (max-width: 48rem) {
  li { grid-template-columns: auto 1fr; padding-inline: 0.9rem; }
  .ways { grid-column: 1 / -1; grid-template-columns: 1fr auto; }
  .ways select { max-inline-size: none; min-inline-size: 0; }
}
</style>
