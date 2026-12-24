<script setup lang="ts">
import { Pause, Play } from '@lucide/vue'
import { usePlayer, type Sound } from '../player'

const props = defineProps<{ id: string; sound: Sound | (() => Sound | Promise<Sound>); label: string; /** The second time slowly. */ twice?: boolean }>()
const { playing, toggle } = usePlayer()
/** A sound that is not in memory is fetched when it is wanted. */
const press = async () => toggle(props.id, typeof props.sound === 'function' ? (playing.value === props.id ? '' : await props.sound()) : props.sound, props.twice)
</script>

<template>
  <button class="play" type="button" :aria-label="playing === id ? 'توقف' : label" :title="label" @click.stop="press">
    <component :is="playing === id ? Pause : Play" :size="20" fill="currentColor" aria-hidden="true" />
  </button>
</template>

<style scoped>
.play { flex: none; inline-size: 2.75rem; block-size: 2.75rem; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--voice); color: #fff; }
.play:hover:not(:disabled) { background: var(--pumpkin); color: var(--ink); }
</style>
