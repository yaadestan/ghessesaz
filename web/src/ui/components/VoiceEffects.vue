<script setup lang="ts">
import { computed } from 'vue'
import { shapedSound } from '@/application/editSound'
import { sampleFor } from '@/domain/casting/casting'
import { VOICE_PRESETS, type Effects } from '@/domain/production/effects'
import { READING_SPEEDS } from '@/domain/production/shaping'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import PlayButton from './PlayButton.vue'

/** How fast a character reads, and one effect for everything it says; the takes stay as they were made, so it is free and can be taken back. */
const { character } = defineProps<{ character: string }>()
const story = useStory()
const studio = useStudio()
const sound = useSound()

const effects = computed(() => story.project.tracks[character]?.effects)
const speed = computed(() => story.project.tracks[character]?.speed)
const steady = computed(() => Boolean(story.project.tracks[character]?.steady))
const same = (preset: Effects) => JSON.stringify(preset) === JSON.stringify(effects.value)
/** A clip as it will sound in the story. */
const heard = computed(() => {
  const sample = sampleFor(story.project.samples, character, 'neutral')
  return sample && shapedSound({ key: sample.id, audio: sample.audio }, { effects: effects.value, speed: speed.value }).sound
})
</script>

<template>
  <section class="effects" aria-label="همهٔ حرف‌های این نقش">
    <h3>همهٔ حرف‌های «{{ character }}» <PlayButton v-if="heard" :id="`effects-${character}`" :sound="heard" :label="`شنیدن ${character} با این تنظیم‌ها`" /></h3>
    <h4>صدا در لحن‌های مختلف</h4>
    <div class="chips"><button type="button" class="choice" :aria-pressed="!steady" @click="studio.setTrack(character, { steady: false })">هر لحن از نمونهٔ خودش</button><button type="button" class="choice" :aria-pressed="steady" @click="studio.setTrack(character, { steady: true })">یک صدا برای همهٔ لحن‌ها</button></div>
    <p class="quiet">{{ steady ? 'همه‌چیز از روی نمونهٔ «معمولی» گفته می‌شود: صدا یکدست‌تر است و احساس کمتر.' : 'احساس بیشتر است. اگر صدایش از جمله‌ای به جملهٔ دیگر زیاد فرق می‌کند، «یک صدا» را بزن.' }} جمله‌هایی که نمونه‌شان عوض می‌شود باید دوباره ساخته شوند؛ برداشت‌های قبلی با برگشتن به همین حالت برمی‌گردند.</p>
    <h4>سرعت خواندن</h4>
    <div class="chips"><button type="button" class="choice" :aria-pressed="speed === undefined" @click="studio.setSpeed(character)">خودکار</button><button v-for="[value, name] in READING_SPEEDS" :key="value" type="button" class="choice" :aria-pressed="speed === value" @click="studio.setSpeed(character, value)">{{ name }}</button></div>
    <p v-if="speed === undefined" class="quiet">جمله‌هایی که برای دنبال کردن تندند، خودشان آرام می‌شوند. راوی آرام‌تر از بقیه می‌خواند.</p>
    <h4>افکت</h4>
    <div class="chips">
      <button type="button" class="choice" :aria-pressed="!effects" @click="studio.setTrack(character, { effects: undefined })">بی‌افکت</button>
      <button v-for="{ name, effects: preset } in VOICE_PRESETS" :key="name" type="button" class="choice" :aria-pressed="same(preset)" @click="studio.setTrack(character, { effects: preset })">{{ name }}</button>
    </div>
    <p v-if="sound.preparing" role="status">دارم روی همهٔ حرف‌ها می‌گذارم…</p>
    <p class="quiet">رایگان است و حرف‌هایی را هم که بعداً می‌سازی می‌گیرد. سرعت یک جملهٔ تنها در منوی سه‌نقطهٔ خودش است. صدای اصلی دست نمی‌خورد.</p>
  </section>
</template>

<style scoped>
.effects { display: grid; gap: 0.6rem; padding-block-start: 1rem; border-block-start: 1px solid var(--line); }
h3 { display: flex; align-items: center; gap: 0.6rem; }
h4 { margin: 0; font-size: 1rem; }
.effects > * { margin-block: 0; }
.chips { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
</style>
