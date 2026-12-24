<script setup lang="ts">
import { computed } from 'vue'
import { soundOfTake, takeKey } from '@/application/project'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { passageAt } from '@/domain/text/passage'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'

/** Draws a word out, or has it said faster, in the sound that is there: nothing is made again and the pitch stays. */
const props = defineProps<{ segment: Segment; take: Take; sentence: string; word: string; nth: number }>()
const PACES = [[0.8, 'تندتر'], [1, 'عادی'], [1.3, 'کمی کشیده'], [1.6, 'کشیده'], [2, 'خیلی کشیده']] as const
const story = useStory()
const studio = useStudio()
const pronunciation = usePronunciation()

const paces = computed(() => story.project.edits[props.segment.id]?.paces ?? [])
const own = computed(() => paces.value.find(({ take, words, nth }) => take === takeKey(props.take) && words === props.word && nth === props.nth))
const by = computed(() => own.value?.by ?? 1)

async function draw(by: number) {
  const { segment, take, word, nth } = props
  const passage = passageAt(props.sentence, word, nth)
  if (!passage || pronunciation.hearing) return
  const before = own.value
  const place = before ? ([before.from, before.to] as const) : by === 1 ? undefined : await pronunciation.locate(passage, take.audio)
  if (!before && by !== 1 && !place) return
  const others = paces.value.filter((pace) => pace !== before)
  await studio.edit(segment.id, { paces: by === 1 || !place ? others : [...others, { take: takeKey(take), words: word, nth, from: place[0], to: place[1], by }] })
  await pronunciation.hear({ before: '', words: props.sentence, after: '', made: soundOfTake(story.project, segment.id, take) })
}
</script>

<template>
  <fieldset :disabled="Boolean(pronunciation.hearing)">
    <legend>«{{ word }}» را چطور بگوید؟</legend>
    <div><button v-for="[value, name] in PACES" :key="value" type="button" class="choice" :aria-pressed="by === value" @click="draw(value)">{{ name }}</button></div>
    <p class="quiet">روی همین برداشت، بدون دوباره ساختن؛ بعدش جمله را می‌شنوی.</p>
  </fieldset>
</template>

<style scoped>
fieldset { display: grid; gap: 0.35rem; min-inline-size: 0; border: 0; }
div { display: flex; flex-wrap: wrap; gap: 0.35rem; }
button { padding-inline: 0.65rem; }
</style>
