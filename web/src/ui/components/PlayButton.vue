<script setup lang="ts">
import { Pause, Play } from '@lucide/vue'
import { usePlayer, type Sound } from '../player'

defineProps<{ id: string; sound: Sound; label: string }>()
const { playing, toggle } = usePlayer()
</script>

<template>
  <button class="play" type="button" :aria-label="playing === id ? 'توقف' : label" :title="label" @click="toggle(id, sound)">
    <component :is="playing === id ? Pause : Play" :size="20" fill="currentColor" aria-hidden="true" />
  </button>
</template>

<style scoped>
.play { flex: none; inline-size: 2.75rem; block-size: 2.75rem; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--ink); color: #fff; }
.play:hover:not(:disabled) { background: var(--pomegranate); }
</style>
