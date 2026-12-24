<script setup lang="ts">
import { ChevronDown, ChevronUp, Magnet, Maximize2, Pause, Play, Repeat, Rows3, SkipBack, StepBack, StepForward, ZoomIn, ZoomOut } from '@lucide/vue'
import { computed } from 'vue'
import { useSound } from '../stores/sound'
import { timecode } from './ruler'
import { useClipTools } from './useClipTools'

/** `near` is how close the tracks are looked at, from 0 (the whole story) to 1. */
const props = defineProps<{ open: boolean; near: number; snaps: boolean; tall: boolean }>()
const emit = defineEmits<{ zoom: [by: number]; near: [share: number]; fit: []; fold: []; snap: []; height: [] }>()
const sound = useSound()

const { hop } = useClipTools()
const LIGHTS = 14
const FLOOR = -42 // dB
/** How many lights of the meter are on. */
const lit = computed(() => Math.round(LIGHTS * Math.max(0, 1 - Math.max(FLOOR, sound.level + 6) / FLOOR)))
</script>

<template>
  <div class="transport" dir="ltr">
    <button type="button" class="icon" aria-label="برو به اول" title="برو به اول (Home)" @click="sound.goTo(0)"><SkipBack :size="20" aria-hidden="true" /></button>
    <button type="button" class="icon" aria-label="تکهٔ قبل" title="تکهٔ قبل (,)" @click="hop(-1)"><StepBack :size="18" aria-hidden="true" /></button>
    <button type="button" class="go" :disabled="sound.isSilent" :aria-label="sound.isPlaying ? 'مکث' : 'پخش قصه'" :title="sound.isSilent ? 'هنوز صدایی ساخته نشده است' : 'پخش و مکث (Space)'" @click="sound.toggle()"><component :is="sound.isPlaying ? Pause : Play" :size="22" fill="currentColor" aria-hidden="true" /></button>
    <button type="button" class="icon" aria-label="تکهٔ بعد" title="تکهٔ بعد (.)" @click="hop(1)"><StepForward :size="18" aria-hidden="true" /></button>
    <button v-if="sound.loop" type="button" class="icon on" aria-label="تکرار بازه را بردار" title="بازه پشت سر هم پخش می‌شود؛ بزن تا برداشته شود (Esc)" @click="sound.loop = undefined"><Repeat :size="18" aria-hidden="true" /></button>
    <p class="time"><b>{{ timecode(sound.at) }}</b><span>{{ timecode(sound.length) }}</span></p>
    <div class="meter" aria-hidden="true"><i v-for="n in LIGHTS" :key="n" :class="{ on: n <= lit, hot: n > LIGHTS - 3 }" /></div>
    <span class="space" />
    <div v-if="open" class="look">
      <button type="button" class="icon" :class="{ on: props.snaps }" :aria-pressed="props.snaps" aria-label="آهنربا" title="آهنربا: تکه‌ها به نشانگر می‌چسبند. موقع کشیدن، Alt برعکسش می‌کند." @click="emit('snap')"><Magnet :size="18" aria-hidden="true" /></button>
      <button type="button" class="icon" :class="{ on: props.tall }" :aria-pressed="props.tall" aria-label="ترک‌های بلند" title="ترک‌های بلندتر، برای دیدن بهتر موج صدا" @click="emit('height')"><Rows3 :size="18" aria-hidden="true" /></button>
      <button type="button" class="icon" aria-label="دورتر" title="دورتر (Ctrl + چرخ ماوس)" @click="emit('zoom', 1 / 1.5)"><ZoomOut :size="20" aria-hidden="true" /></button>
      <input class="near" type="range" min="0" max="1" step="0.01" :value="props.near" aria-label="نزدیکی تایم‌لاین" title="نزدیکی" @input="emit('near', Number(($event.target as HTMLInputElement).value))" />
      <button type="button" class="icon" aria-label="نزدیک‌تر" title="نزدیک‌تر (Ctrl + چرخ ماوس)" @click="emit('zoom', 1.5)"><ZoomIn :size="20" aria-hidden="true" /></button>
      <button type="button" class="icon" aria-label="همهٔ قصه در یک نگاه" title="همهٔ قصه در یک نگاه" @click="emit('fit')"><Maximize2 :size="18" aria-hidden="true" /></button>
    </div>
    <button type="button" class="icon fold" :aria-expanded="open" :aria-label="open ? 'بستن تایم‌لاین' : 'باز کردن تایم‌لاین'" :title="open ? 'بستن تایم‌لاین (T)' : 'باز کردن تایم‌لاین (T)'" @click="emit('fold')"><component :is="open ? ChevronDown : ChevronUp" :size="20" aria-hidden="true" /></button>
  </div>
</template>

<style scoped>
.transport { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; padding: 0.35rem 0.75rem; }
.go, .go:hover:not(:disabled) { inline-size: 2.9rem; min-block-size: 2.9rem; padding: 0; border: 0; border-radius: 50%; background: var(--saffron); color: var(--ink); }
.time { display: flex; align-items: baseline; gap: 0.6rem; margin-inline: 0.75rem; font-variant-numeric: tabular-nums; }
.time b { min-inline-size: 5.2ch; font-size: 1.35rem; line-height: 1.4; }
.time span { color: var(--quiet); }
.meter { display: flex; gap: 3px; }
.meter i { inline-size: 6px; block-size: 1.2rem; border-radius: 2px; background: var(--line); }
.meter .on { background: var(--turquoise); }
.meter .on.hot { background: var(--pumpkin); }
.space { flex: 1; }
.on, .on:hover:not(:disabled) { background: var(--saffron); color: var(--ink); }
.look { display: flex; align-items: center; gap: 0.25rem; }
.near { inline-size: 7rem; }
@media (max-width: 64rem) { .near { display: none; } }
@media (max-width: 47.99rem) { .time { margin-inline: 0.25rem; } .time span, .meter, .fold { display: none; } }
</style>
