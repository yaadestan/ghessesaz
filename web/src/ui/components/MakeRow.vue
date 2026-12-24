<script setup lang="ts">
import { Clock, LoaderCircle, Sparkles } from '@lucide/vue'
import type { Component } from 'vue'
import type { Sound } from '../player'
import PlayButton from './PlayButton.vue'

/** One thing that can be made, in a list: hear it, or make it. What else can be done with it stands in the slot. */
defineProps<{ name: string; note: string; icon: Component; sound?: { id: string; audio: Sound | (() => Sound | Promise<Sound>) }; state?: 'working' | 'waiting'; makes?: boolean; disabled?: boolean; why?: string }>()
defineEmits<{ make: [] }>()
</script>

<template>
  <li :class="state">
    <span v-if="state" class="none" role="status" :aria-label="state === 'working' ? 'در حال ساخت' : 'در نوبت ساختن'"><LoaderCircle v-if="state === 'working'" :size="20" aria-hidden="true" /><Clock v-else :size="18" aria-hidden="true" /></span>
    <PlayButton v-else-if="sound" :id="sound.id" :sound="sound.audio" :label="`شنیدن ${name}`" />
    <span v-else class="none" aria-hidden="true"><component :is="icon" :size="18" /></span>
    <div class="what">
      <b>{{ name }}</b>
      <span class="quiet">{{ note }}{{ state === 'working' ? '، در حال ساخت…' : state === 'waiting' ? '، در نوبت' : sound ? '' : '، ساخته نشده' }}</span>
      <slot name="detail" />
    </div>
    <button v-if="makes" type="button" class="make" :disabled="disabled || Boolean(state)" :title="why" :aria-label="`${sound ? 'دوباره بساز' : 'بساز'}: ${name}`" @click="$emit('make')"><Sparkles :size="16" aria-hidden="true" />{{ sound ? 'دوباره' : 'بساز' }}</button>
    <slot />
  </li>
</template>

<style scoped>
li { display: flex; align-items: center; gap: 0.35rem; padding-block: 0.5rem; }
li + li { border-block-start: 1px solid var(--line); }
.working { background: var(--note); }
.none { display: grid; place-items: center; flex: none; inline-size: 2.75rem; block-size: 2.75rem; border: 2px dashed var(--quiet); border-radius: 50%; color: var(--quiet); }
.working .none svg { animation: turn 1.2s linear infinite; }
@keyframes turn { to { rotate: 1turn; } }
@media (prefers-reduced-motion: reduce) { .working .none svg { animation: none; } }
.what { flex: 1; display: grid; min-inline-size: 0; padding-inline: 0.35rem; line-height: 1.6; }
.what span { font-size: 0.8125rem; }
.make { flex: none; padding-inline: 0.6rem; font-size: 0.875rem; }
</style>
