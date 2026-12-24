<script setup lang="ts">
import { EllipsisVertical, Headphones, Volume2, VolumeX } from '@lucide/vue'
import type { Track } from '@/domain/production/timeline'
import { fa } from '../digits'

/** The name of a track, whether it is heard, and how loud. */
defineProps<{ name: string; ink?: string; track: Track }>()
const emit = defineEmits<{ change: [track: Track]; menu: [event: Event] }>()
</script>

<template>
  <div class="head" dir="rtl" :style="{ '--voice': ink }" @contextmenu="emit('menu', $event)">
    <b :title="name">{{ name }}</b>
    <button type="button" class="icon" :aria-pressed="Boolean(track.solo)" :aria-label="`فقط ${name} شنیده شود`" title="فقط همین شنیده شود" @click="emit('change', { solo: !track.solo })"><Headphones :size="16" aria-hidden="true" /></button>
    <button type="button" class="icon" :aria-pressed="Boolean(track.muted)" :aria-label="`بی‌صدا کردن ${name}`" :title="track.muted ? 'بی‌صداست' : 'بی‌صدا کن'" @click="emit('change', { muted: !track.muted })"><component :is="track.muted ? VolumeX : Volume2" :size="16" aria-hidden="true" /></button>
    <button type="button" class="icon" aria-haspopup="menu" :aria-label="`کارهای ${name}`" title="کارهای دیگر" @click="emit('menu', $event)"><EllipsisVertical :size="16" aria-hidden="true" /></button>
    <input type="range" dir="ltr" min="-12" max="6" step="1" :value="track.gain ?? 0" :aria-label="`بلندی ${name}`" :title="`بلندی: ${fa(track.gain ?? 0)} دسی‌بل. دوبار کلیک: معمولی`" @dblclick="emit('change', { gain: 0 })" @change="emit('change', { gain: Number(($event.target as HTMLInputElement).value) })" />
  </div>
</template>

<style scoped>
.head { display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, auto); align-content: center; align-items: center; padding: 0.1rem 0.6rem; border-inline-start: 5px solid var(--voice, var(--turquoise)); }
b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.9375rem; }
button { min-block-size: 1.8rem; inline-size: 1.8rem; color: var(--quiet); }
button[aria-pressed='true'], button[aria-pressed='true']:hover { background: var(--saffron); color: var(--ink); }
input { grid-column: 1 / -1; min-block-size: 1.1rem; block-size: 1.1rem; }
@media (pointer: coarse) { button { min-block-size: 2.2rem; } }
@media (max-width: 47.99rem) { .head { grid-template-columns: repeat(3, auto); padding-inline: 0.3rem; justify-content: start; } b { grid-column: 1 / -1; font-size: 0.8125rem; } input { display: none; } button { inline-size: 1.7rem; } }
</style>
