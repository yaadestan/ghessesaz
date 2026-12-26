<script setup lang="ts">
import { RotateCcw } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { CUT_IN, overlapOf } from '@/domain/production/overlap'
import SecondsField from '../components/SecondsField.vue'
import { exact, fa } from '../digits'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'

/** When a clip begins, the silence before it and its loudness. */
const props = defineProps<{ id: string }>()
const story = useStory()
const sound = useSound()
const studio = useStudio()
const clip = computed(() => sound.clips.find((c) => c.id === props.id))
const edit = computed(() => story.project.edits[props.id])
/** Whether something of the place was changed; the pace of words and the rests are not. */
const moved = computed(() => Boolean(clip.value?.overlap) || Object.entries(edit.value ?? {}).some(([key, value]) => !['paces', 'rests'].includes(key) && value !== undefined))
const first = computed(() => sound.clips[0]?.id === props.id)
/** Seconds of the voice before it that it takes, as heard now. */
const over = ref(0)
const overlap = computed(() => clip.value?.overlap)
const kind = computed(() => (overlap.value === undefined ? 'after' : overlap.value === 'together' ? 'together' : 'jumps'))
const WHEN = { after: ['بعد از حرف قبلی', undefined], jumps: ['می‌پرد وسط حرف قبلی', CUT_IN], together: ['هم‌زمان با قبلی', 'together'] } as const
const gap = ref(0)
const gain = ref(0)
watch([clip, edit], () => {
  gap.value = clip.value?.gap ?? 0
  gain.value = edit.value?.gain ?? 0
  over.value = clip.value ? Math.round(overlapOf(clip.value) * 10) / 10 : 0
}, { immediate: true })
</script>

<template>
  <fieldset v-if="clip">
    <legend>جایش در قصه</legend>
    <template v-if="clip.onto !== undefined">
      <div class="when" role="radiogroup" aria-label="کی شروع شود؟">
        <button v-for="([name, value], id) in WHEN" :key="id" type="button" role="radio" class="choice" :aria-checked="kind === id" :aria-pressed="kind === id" @click="kind !== id && studio.place(clip, { overlap: value })">{{ name }}</button>
      </div>
      <label v-if="kind === 'jumps'"><span>چند ثانیه زودتر از تمام شدن قبلی <b>{{ exact(over) }}</b></span><input v-model.number="over" type="range" dir="ltr" min="0.2" :max="Math.max(3, over)" step="0.1" @change="studio.place(clip, { overlap: over })" /></label>
      <p v-if="overlap" class="quiet">صدای قبلی خودش کمی پایین می‌رود تا هر دو فهمیده شوند. پخشش کن و ببین به دلت می‌نشیند.</p>
    </template>
    <p v-else-if="!first && clip.speaker" class="quiet">حرف قبلی هم از همین گوینده است؛ کسی وسط حرف خودش نمی‌پرد.</p>
    <div v-if="!overlap" class="gap"><span>سکوت پیش از این <SecondsField :model-value="gap" label="سکوت پیش از این" @update:model-value="studio.place(clip, { overlap: undefined, gap: $event })" /></span><input v-model.number="gap" aria-label="سکوت پیش از این" type="range" min="0" :max="Math.max(4, Math.ceil(clip.gap))" step="0.05" @change="studio.place(clip, { overlap: undefined, gap })" /></div>
    <label><span>بلندی <b>{{ gain ? `${fa(Math.abs(gain))} دسی‌بل ${gain > 0 ? 'بلندتر' : 'آرام‌تر'}` : 'معمولی' }}</b></span><input v-model.number="gain" type="range" min="-12" max="6" step="1" @change="studio.edit(id, { gain })" /></label>
    <button v-if="moved" type="button" class="bare" @click="studio.reset(id)"><RotateCcw :size="18" aria-hidden="true" />مثل اول</button>
  </fieldset>
</template>

<style scoped>
fieldset { display: grid; gap: 0.5rem; justify-items: start; border: 0; }
label, .gap { display: grid; inline-size: 100%; }
.when { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.when button { min-block-size: 2.75rem; }
span { display: flex; align-items: center; justify-content: space-between; }
</style>
