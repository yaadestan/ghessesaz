<script setup lang="ts">
import { ArrowLeft, Drama, KeyRound, WandSparkles } from '@lucide/vue'
import { computed } from 'vue'
import { fa } from '../digits'
import { confirmed } from '../ask'
import { inkOf } from '../colours'
import StudioKey from '../components/StudioKey.vue'
import VoiceCard from '../components/VoiceCard.vue'
import { useCasting } from '../stores/casting'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'

const emit = defineEmits<{ next: [] }>()
const story = useStory()
const casting = useCasting()
const settings = useSettings()
const waiting = computed(() => story.silentCharacters.join('، '))

async function castWithStudio() {
  const detail = `حدود ${fa(casting.costOfAll)} کاراکتر از اعتبار ElevenLabs تو کم می‌شود.`
  if (await confirmed(`برای ${waiting.value} صدا بسازم؟`, 'بساز', detail)) await casting.castEveryone()
}
</script>

<template>
  <div class="step">
    <div class="heading">
      <h2>{{ waiting ? `صدای ${waiting} مانده است` : 'همهٔ نقش‌ها صدا دارند' }}</h2>
      <p>هر نقش با یک نمونهٔ ۳ تا ۵ ثانیه‌ای جان می‌گیرد. لحن و حتی فضای اتاق هم از همان نمونه می‌آید، پس در جای ساکت و نزدیک میکروفون بخوان. فقط صدای خودت یا کسی را بگذار که اجازه داده است.</p>
    </div>

    <div v-if="waiting" class="actions">
      <button class="primary" type="button" @click="story.castWithStockVoices()"><Drama :size="20" aria-hidden="true" />به همه صدای آماده بده</button>
      <button v-if="settings.elevenLabsKey" type="button" :disabled="Boolean(casting.busy)" @click="castWithStudio"><WandSparkles :size="18" aria-hidden="true" />با ElevenLabs بساز (حدود {{ fa(casting.costOfAll) }} کاراکتر)</button>
    </div>

    <details>
      <summary><KeyRound :size="18" aria-hidden="true" />ساخت خودکار صدا با کلید ElevenLabs</summary>
      <StudioKey />
    </details>
    <p v-if="casting.busy" class="notice" role="status">{{ casting.busy }}…</p>
    <p v-if="casting.error" class="warn" role="alert">{{ casting.error }}</p>

    <div class="voices"><VoiceCard v-for="name in story.characters" :key="name" :character="name" :ink="inkOf(name, story.characters)" /></div>

    <div class="next"><button class="primary" type="button" :disabled="Boolean(waiting) && !settings.elevenLabsKey" @click="emit('next')">برو سراغ ساخت قصه<ArrowLeft :size="20" aria-hidden="true" /></button></div>
  </div>
</template>

<style scoped>
.voices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 25rem), 1fr)); gap: 1.25rem; align-items: start; }
</style>
