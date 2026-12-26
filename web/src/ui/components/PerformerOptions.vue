<script setup lang="ts">
import { computed } from 'vue'
import { fitsInBrowser, type SpeechPlace } from '../services'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import StudioKey from './StudioKey.vue'

/** Who speaks the story, where, and how carefully. */
const story = useStory()
const production = useProduction()
const settings = useSettings()

type Place = SpeechPlace | 'elevenlabs'
const place = computed<Place>({
  get: () => (production.paid ? 'elevenlabs' : settings.speechPlace),
  set: (chosen) => {
    if (chosen !== 'elevenlabs') settings.speechPlace = chosen
    void story.performBy(chosen === 'elevenlabs' ? chosen : 'pokka')
  },
})
</script>

<template>
  <div class="options">
    <fieldset :disabled="production.running">
      <legend>چه کسی اجرا کند؟</legend>
      <label><input v-model="place" type="radio" value="browser" /> Pokka در همین مرورگر (رایگان، بار اول حدود ۵۳۰ مگابایت دانلود)</label>
      <label><input v-model="place" type="radio" value="engine" :disabled="!settings.engineFound" /> Pokka روی کامپیوتر {{ settings.engineFound ? '(رایگان، روشن است)' : '(روشن نیست)' }}</label>
      <label><input v-model="place" type="radio" value="elevenlabs" /> ElevenLabs، کل قصه (با کلید و اعتبار خودت)</label>
    </fieldset>
    <fieldset v-if="!production.paid" :disabled="production.running">
      <legend>چقدر وسواس؟</legend>
      <label><input v-model="settings.care" type="radio" value="quick" /> سریع، ۲ برداشت از هر جمله</label>
      <label><input v-model="settings.care" type="radio" value="careful" /> دقیق، ۴ برداشت و صدای یکدست‌تر</label>
    </fieldset>
    <template v-if="production.paid">
      <StudioKey />
      <p>ElevenLabs برای هر نقش صدایی تازه از روی توصیفش می‌سازد و حرف‌ها را با لحن خودشان اجرا می‌کند. نمونهٔ صدای قدم قبل لازم نیست. برداشت‌های Pokka هم سر جایشان می‌مانند.</p>
    </template>
    <p v-else-if="place === 'browser' && !fitsInBrowser()" class="notice">ساختن در مرورگر حدود یک گیگابایت حافظهٔ آزاد می‌خواهد و گوشی‌ها و تبلت‌ها معمولاً صفحه را می‌بندند. قصه را روی کامپیوتر بساز؛ شنیدن و ویرایش متن این‌جا هم کار می‌کند.</p>
  </div>
</template>

<style scoped>
.options { display: grid; gap: 1rem; }
fieldset { border: 0; display: grid; gap: 0.4rem; }
</style>
