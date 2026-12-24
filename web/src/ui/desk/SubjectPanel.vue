<script setup lang="ts">
import { ArrowRight, MousePointerClick, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import { isSpeech, type Pause } from '@/domain/story/story'
import { inkOf } from '../colours'
import PerformerOptions from '../components/PerformerOptions.vue'
import SceneSounds from '../components/SceneSounds.vue'
import SecondsField from '../components/SecondsField.vue'
import SpokenLines from '../components/SpokenLines.vue'
import SoundRow from '../components/SoundRow.vue'
import VoiceCard from '../components/VoiceCard.vue'
import { useDesk } from '../stores/desk'
import { useStory } from '../stores/story'
import LinePanel from './LinePanel.vue'
import PlaceSliders from './PlaceSliders.vue'

/** Everything about what is chosen: a line, a character, or who makes the voices. */
const desk = useDesk()
const story = useStory()
const sound = computed(() => (desk.line && !isSpeech(desk.line) ? desk.line : undefined))
</script>

<template>
  <section aria-label="تنظیم‌ها">
    <template v-if="desk.character">
      <VoiceCard :key="desk.character" :character="desk.character" :ink="inkOf(desk.character, story.characters)" />
      <h2>حرف‌های {{ desk.character }}</h2>
      <SpokenLines :character="desk.character" in-studio />
    </template>
    <template v-else-if="desk.subject === 'lines'"><h2>حرف‌های نقش‌ها</h2><SpokenLines in-studio /></template>
    <PerformerOptions v-else-if="desk.subject === 'maker'" />
    <template v-else-if="desk.subject === 'sounds'"><h2>صداهای صحنه و آهنگ</h2><SceneSounds in-studio /></template>
    <LinePanel v-else-if="desk.line && isSpeech(desk.line) && desk.segment" :key="desk.line.id" :line="desk.line" :segment="desk.segment" />
    <template v-else-if="sound">
      <button type="button" class="bare back" @click="desk.show('sounds')"><ArrowRight :size="18" aria-hidden="true" />همهٔ صداها</button>
      <template v-if="sound.kind === 'pause'">
        <h2>سکوت</h2>
        <div class="seconds">طول سکوت <SecondsField :model-value="sound.seconds" label="طول سکوت" :least="0.05" @update:model-value="story.editEntry<Pause>(sound.id, { seconds: $event })" /></div>
      </template>
      <template v-else>
        <SoundRow :entry="sound" />
        <PlaceSliders :key="sound.id" :id="sound.id" />
      </template>
      <button type="button" class="bare warn" @click="story.removeEntry(sound.id)"><Trash2 :size="18" aria-hidden="true" />پاک کردن از قصه</button>
    </template>
    <div v-else class="hint">
      <MousePointerClick :size="36" aria-hidden="true" />
      <h2>روی یک جمله بزن</h2>
      <p>لحن، برداشت‌ها، تلفظ کلمه‌ها و فاصله‌اش این‌جا می‌آید. روی نام یک نقش بزنی، صدایش را عوض می‌کنی.</p>
      <p>همهٔ کارها با کیبورد هم انجام می‌شود. برای دیدن میان‌برها <kbd>?</kbd> را بزن.</p>
    </div>
  </section>
</template>

<style scoped>
section { display: grid; align-content: start; gap: 1.25rem; overflow-y: auto; padding: 1.25rem 1rem; background: var(--surface); scrollbar-width: thin; }
.seconds { display: flex; align-items: center; gap: 0.75rem; }
.warn, .back { justify-self: start; }
.hint { display: grid; gap: 0.75rem; justify-items: center; padding-block: 2.5rem; text-align: center; }
.hint svg { color: var(--turquoise); }
</style>
