<script setup lang="ts">
/** The mark of the program: a pumpkin whose ribs are the bars of a sound wave. They move while something plays. */
defineProps<{ singing?: boolean }>()
const RIBS = [
  { x: 6, height: 44, tone: 'dark' },
  { x: 22, height: 64, tone: 'light' },
  { x: 40, height: 76, tone: 'dark' },
  { x: 58, height: 64, tone: 'light' },
  { x: 74, height: 44, tone: 'dark' },
]
</script>

<template>
  <svg viewBox="0 0 100 100" aria-hidden="true" :class="{ singing }">
    <path class="stem" d="M46 22c0-9 3-14 12-17l4 7c-5 2-6 5-6 10z" />
    <rect v-for="({ x, height, tone }, i) in RIBS" :key="x" :class="tone" :x="x" :y="56 - height / 2" width="20" :height="height" rx="10" :style="{ animationDelay: `${i * -0.17}s` }" />
  </svg>
</template>

<style scoped>
svg { display: block; overflow: visible; }
.stem { fill: var(--leaf); }
.light { fill: var(--pumpkin); }
.dark { fill: var(--pumpkin-deep); }
rect { transform-box: fill-box; transform-origin: center; }
.singing rect { animation: sing 0.6s ease-in-out infinite alternate; }
@keyframes sing { from { transform: scaleY(0.72); } to { transform: scaleY(1.12); } }
@media (prefers-reduced-motion: reduce) { .singing rect { animation: none; } }
</style>
