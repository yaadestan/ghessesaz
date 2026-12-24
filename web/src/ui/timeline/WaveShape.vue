<script setup lang="ts">
import { computed } from 'vue'
import { envelope } from '@/domain/audio/envelope'
import type { Samples } from '@/domain/audio/signal'

/** The outline of a sound, stretched to its box, so that zooming needs no new drawing. `full` fills the height whatever the loudness. */
const props = withDefaults(defineProps<{ sound: Samples; full?: boolean; /** A factor. */ gain?: number }>(), { gain: 1 })

const shape = computed(() => {
  const tops = envelope(props.sound)
  const scale = props.full ? 46 / Math.max(1e-6, tops.reduce((a, b) => Math.max(a, b), 0)) : 62 * props.gain
  const half = tops.map((top) => Math.max(1, Math.min(48, top * scale)))
  const upper = half.map((h, x) => `${x} ${(50 - h).toFixed(1)}`)
  const lower = half.map((h, x) => `${x} ${(50 + h).toFixed(1)}`).reverse()
  return { width: tops.length - 1, path: `M${[...upper, ...lower].join('L')}Z` }
})
</script>

<template>
  <svg :viewBox="`0 0 ${shape.width} 100`" preserveAspectRatio="none" aria-hidden="true"><path :d="shape.path" /></svg>
</template>

<style scoped>
svg { display: block; inline-size: 100%; block-size: 100%; fill: currentColor; }
</style>
