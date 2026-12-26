<script setup lang="ts">
import { Pencil, Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import { BUILT_IN } from '@/application/dictionary'
import type { PerformerName } from '@/domain/story/delivery'
import { useStory } from '../stores/story'
import { usePronunciation } from '../stores/pronunciation'
import PhonemeGuide from './PhonemeGuide.vue'
import WordEditor from './WordEditor.vue'

const story = useStory()
const pronunciation = usePronunciation()
const PERFORMERS: Record<PerformerName, string> = { pokka: 'Pokka', elevenlabs: 'ElevenLabs' }
const performer = ref<PerformerName>(story.project.performer)
const words = computed(() => pronunciation.words[performer.value].toSorted((a, b) => a.word.localeCompare(b.word, 'fa')))
const typed = ref('')
const editing = ref('')
const isOwn = (word: string) => pronunciation.own[performer.value].some((mine) => mine.word === word)
const isNew = computed(() => Boolean(editing.value) && !words.value.some(({ word }) => word === editing.value))

function begin() {
  editing.value = typed.value.trim()
  typed.value = ''
}
</script>

<template>
  <div class="page">
    <div class="heading">
      <h1>تلفظ‌ها</h1>
      <p>کلمه‌هایی که صدا غلط می‌خواند، با تلفظ درستشان. متن قصه عوض نمی‌شود و در همهٔ قصه‌ها به کار می‌رود. در استودیو هم روی هر کلمه کلیک راست کن و همان‌جا درستش کن.</p>
    </div>
    <div class="panel dictionary">
      <div class="head">
        <div class="who" role="radiogroup" aria-label="واژه‌نامهٔ کدام صدا">
          <button v-for="(name, id) in PERFORMERS" :key="id" type="button" role="radio" :aria-checked="performer === id" @click="performer = id; editing = ''">{{ name }}</button>
        </div>
        <form @submit.prevent="begin">
          <input v-model="typed" aria-label="کلمهٔ تازه" placeholder="کلمه، همان‌طور که در متن است" />
          <button type="submit" :disabled="!typed.trim()"><Plus :size="18" aria-hidden="true" />اضافه کن</button>
        </form>
      </div>
      <div v-if="isNew" class="edit"><h3>{{ editing }}</h3><WordEditor :word="editing" :performer="performer" @saved="editing = ''" /></div>
      <ul v-if="words.length">
        <li v-for="{ word, use } in words" :key="word">
          <button class="entry" type="button" :aria-expanded="editing === word" @click="editing = editing === word ? '' : word">
            <strong>{{ word }}</strong><bdi>{{ use }}</bdi><span class="quiet">{{ isOwn(word) ? 'از تو' : 'از برنامه' }}</span><Pencil :size="18" aria-hidden="true" />
          </button>
          <div v-if="editing === word" class="edit"><WordEditor :word="word" :performer="performer" @saved="editing = ''" /></div>
        </li>
      </ul>
      <p v-else-if="!isNew" class="empty quiet">هنوز کلمه‌ای برای {{ PERFORMERS[performer] }} نیست.{{ BUILT_IN[performer].length ? '' : ' اگر کلمه‌ای را غلط خواند، این‌جا اضافه‌اش کن.' }}</p>
    </div>
    <PhonemeGuide class="panel guide" />
  </div>
</template>

<style scoped>
.dictionary { overflow: clip; }
.head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.75rem; padding: 1rem 1.25rem; }
.head form, .who { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.head form { flex: 0 1 26rem; }
.head input { flex: 1 1 10rem; min-inline-size: 0; }
.who [aria-checked='true'] { background: var(--saffron); border-color: var(--saffron); color: var(--ink); font-weight: 800; }
li, .dictionary > .edit { border-block-start: 1px solid var(--line); }
.entry { display: grid; grid-template-columns: minmax(5rem, 12rem) 1fr auto auto; gap: 0.75rem; inline-size: 100%; min-block-size: 3.25rem; padding-inline: 1.25rem; border: 0; border-radius: 0; text-align: start; }
.entry bdi { font-size: 1.15rem; }
.edit { display: grid; gap: 0.75rem; padding: 1rem 1.25rem; background: var(--ground); }
.empty { padding: 0 1.25rem 1.25rem; }
.guide { padding: 1.25rem; }
</style>
