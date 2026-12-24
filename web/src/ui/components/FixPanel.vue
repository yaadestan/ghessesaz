<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { computed, ref } from 'vue'
import { actingCost } from '@/application/castVoices'
import { COMPLAINTS, type Complaint } from '@/domain/production/revision'
import type { Segment } from '@/domain/production/segment'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { fa } from '../digits'
import { useProduction } from '../stores/production'
import { useStory } from '../stores/story'

/** What is wrong with a take, in the user's terms; each answer leads to something that really changes the sound. */
const props = defineProps<{ segment: Segment }>()
const story = useStory()
const production = useProduction()

const words = computed(() => [...new Set(props.segment.text.split(/[^\p{L}\p{M}\u200c]+/u).filter(Boolean))])
const word = ref('')
const use = ref('')
const wish = ref(story.project.wishes[props.segment.id] ?? '')

async function direct() {
  await story.wish(props.segment.id, wish.value)
  await production.again(props.segment)
}
</script>

<template>
  <fieldset :disabled="production.running">
    <legend>چه ایرادی دارد؟</legend>
    <div class="actions">
      <button v-for="(name, id) in COMPLAINTS" :key="id" type="button" @click="production.complain(segment, id as Complaint)">{{ name }}</button>
    </div>
    <p class="quiet">اگر برداشت بهتری ساخته شده باشد همان می‌آید، وگرنه برداشت تازه ساخته می‌شود.</p>

    <form @submit.prevent="production.respell(segment, word, use.trim())">
      <label>این کلمه را غلط خواند
        <select v-model="word"><option value="" disabled>انتخاب کن</option><option v-for="w in words" :key="w">{{ w }}</option></select>
      </label>
      <label>این‌طور بخواند<input v-model="use" placeholder="املای دیگر یا هم‌معنی" /></label>
      <button type="submit" :disabled="!word || !use.trim()">درستش کن</button>
    </form>

    <label>لحنش باید این باشد
      <select :value="segment.mood" @change="production.changeMood(segment, ($event.target as HTMLSelectElement).value as Mood)">
        <option v-for="mood in MOOD_IDS" :key="mood" :value="mood">{{ MOODS[mood] }}</option>
      </select>
    </label>

    <form v-if="production.paid" @submit.prevent="direct">
      <label class="wide">توضیح برای ElevenLabs<input v-model="wish" placeholder="مثلاً: با خندهٔ کوتاه در آخر؛ انگلیسی بهتر جواب می‌دهد" /></label>
      <button type="submit" :disabled="!wish.trim()">با این توضیح بساز</button>
      <span class="quiet">هر بار ساختن حدود {{ fa(actingCost([segment])) }} کاراکتر از اعتبارت کم می‌کند.</span>
    </form>
    <button v-else type="button" @click="production.again(segment)"><RefreshCw :size="18" aria-hidden="true" />فقط دوباره بساز</button>
  </fieldset>
</template>

<style scoped>
fieldset { grid-column: 1 / -1; display: grid; gap: 0.75rem; justify-items: start; margin: 0; padding: 1rem; border: 0; border-radius: 0.75rem; background: var(--mist); }
legend { float: inline-start; }
form, label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
form { inline-size: 100%; }
.wide { flex: 1 1 20rem; }
.wide input { flex: 1 1 12rem; min-inline-size: 0; }
</style>
