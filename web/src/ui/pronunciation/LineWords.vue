<script setup lang="ts">
import { computed } from 'vue'
import { timesIn, type Spot } from '@/domain/text/lexicon'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'

/** A line whose words can be chosen, to change how they are said. */
const props = defineProps<{ text: string; /** Words that are said in another way in one place only. */ said?: readonly Spot[] }>()
const chosen = defineModel<{ word: string; nth: number }>()
const story = useStory()
const pronunciation = usePronunciation()
const parts = computed(() => {
  let before = ''
  return props.text.split(/([\p{L}\p{M}\u200c]+)/u).map((text, i) => {
    const nth = i % 2 ? timesIn(before, text) : -1
    before += text
    const spelling = i % 2 ? (props.said?.find((spot) => spot.word === text && spot.nth === nth)?.use ?? pronunciation.spellingOf(story.project.performer, text)) : undefined
    return { text, nth, isWord: i % 2 === 1, spelling }
  })
})
const isChosen = (word: string, nth: number) => chosen.value?.word === word && chosen.value.nth === nth
</script>

<template>
  <p>
    <template v-for="({ text: part, isWord, nth, spelling }, i) in parts" :key="i">
      <button v-if="isWord" type="button" :class="{ known: spelling }" :aria-pressed="isChosen(part, nth)" :title="spelling ? `تلفظ: ${spelling}` : 'تغییر تلفظ'" @click="chosen = isChosen(part, nth) ? undefined : { word: part, nth }">{{ part }}</button><template v-else>{{ part }}</template>
    </template>
  </p>
</template>

<style scoped>
button { display: inline; min-block-size: 0; padding: 0.1rem 0.05rem; border: 0; border-radius: 0.25rem; background: none; font: inherit; transition: none; }
button:hover:not(:disabled) { background: var(--note); }
button[aria-pressed='true'], button[aria-pressed='true']:hover { background: var(--saffron); color: var(--ink); }
.known { text-decoration: underline dotted var(--turquoise) 2px; text-underline-offset: 0.4em; }
@media (pointer: coarse) { button { min-block-size: 2rem; } }
</style>
