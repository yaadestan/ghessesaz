<script setup lang="ts">
import { soundOfTake } from '@/application/project'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { drawnBy, drawOut } from '../drawOut'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'

/** Draws a word or its ending out, or has it said faster, in the sound that is there: nothing is made again and the pitch stays. */
const props = defineProps<{ segment: Segment; take: Take; sentence: string; word: string; nth: number }>()
const PARTS = [
  { ending: false, title: 'همهٔ کلمه', paces: [[0.8, 'تندتر'], [1, 'عادی'], [1.3, 'کمی کشیده'], [1.6, 'کشیده'], [2, 'خیلی کشیده']] },
  { ending: true, title: 'فقط کسرهٔ آخرش، مثل «رباتِ»', paces: [[1, 'عادی'], [1.4, 'کمی کشیده'], [1.8, 'کشیده'], [2.4, 'خیلی کشیده']] },
] as const
const story = useStory()
const pronunciation = usePronunciation()

async function draw(ending: boolean, by: number) {
  const { segment, take, sentence } = props
  if (pronunciation.hearing || !(await drawOut({ ...props, ending }, by))) return
  await pronunciation.hear({ before: '', words: sentence, after: '', made: soundOfTake(story.project, segment.id, take) })
}
</script>

<template>
  <fieldset :disabled="Boolean(pronunciation.hearing)">
    <legend>«{{ word }}» را چطور بگوید؟</legend>
    <div v-for="{ ending, title, paces } in PARTS" :key="title" role="group" :aria-label="title">
      <span class="quiet">{{ title }}</span>
      <button v-for="[value, name] in paces" :key="value" type="button" class="choice" :aria-pressed="drawnBy({ ...props, ending }) === value" @click="draw(ending, value)">{{ name }}</button>
    </div>
    <p class="quiet">روی همین برداشت، بدون دوباره ساختن؛ بعدش جمله را می‌شنوی.</p>
  </fieldset>
</template>

<style scoped>
fieldset { display: grid; gap: 0.35rem; min-inline-size: 0; border: 0; }
div { display: flex; flex-wrap: wrap; gap: 0.35rem; }
span { flex-basis: 100%; }
button { padding-inline: 0.65rem; }
</style>
