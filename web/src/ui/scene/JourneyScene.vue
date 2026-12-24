<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { usePlayer } from '../player'
import PumpkinMark from './PumpkinMark.vue'
import { GROUND, ROAD_LINE, roadHeight } from './road'
import { useRolling } from './useRolling'

/** The story's way from its text to its sound: the pumpkin is where the work is, from 0 to 1. */
const props = defineProps<{ way: number; slim?: boolean }>()
const { playing } = usePlayer()

const scene = useTemplateRef<HTMLElement>('scene')
const turnLength = () => (Math.PI * 64) / (scene.value?.clientWidth ?? 1200)
const { at, angle } = useRolling(() => 0.07 + 0.86 * props.way, turnLength, -0.08)

const along = (t: number) => ({ left: `${100 * (1 - t)}%`, top: `${roadHeight(t)}%` })
/** The wolf keeps an eye on the pumpkin. */
const gaze = computed(() => `translate(${Math.max(-3, Math.min(3, (0.5 - at.value) * 9))} 0)`)
</script>

<template>
  <div ref="scene" class="scene" :class="{ slim }">
    <div class="sun" aria-hidden="true" />
    <div class="land art" aria-hidden="true">
      <svg class="hills" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path class="far" d="M0 60C10 30 24 26 38 50S66 58 78 52s16-4 22 0v50H0z" />
        <path class="near" d="M0 64c10-12 20-10 30-1s22 4 34-4 26-4 36 3v40H0z" />
      </svg>
      <svg class="wolf" viewBox="0 0 100 90">
        <path d="M10 90V38L18 4l20 20h24L82 4l8 34v52z" />
        <g class="eyes"><circle cx="34" cy="46" r="9" /><circle cx="66" cy="46" r="9" /></g>
        <g class="pupils" :transform="gaze"><circle cx="34" cy="46" r="4" /><circle cx="66" cy="46" r="4" /></g>
      </svg>
      <svg class="ground" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path class="earth" :d="GROUND" />
        <path class="road" :d="ROAD_LINE" />
      </svg>
      <svg v-for="(tree, i) in [0.03, 0.255, 0.285, 0.44, 0.745, 0.985]" :key="tree" class="tree" :class="{ small: i % 2 }" :style="along(tree)" viewBox="0 0 30 80">
        <path d="M15 0c11 20 14 34 14 46 0 14-6 21-14 21S1 60 1 46C1 34 4 20 15 0z" /><path class="trunk" d="M12.5 60h5v20h-5z" />
      </svg>
      <div class="pumpkin" :style="along(at)"><PumpkinMark :singing="Boolean(playing)" :style="{ transform: `rotate(${angle}deg)` }" /></div>
    </div>

    <div class="sky"><slot /></div>
  </div>
</template>

<style scoped>
.scene { --land: clamp(9rem, 14vw, 12rem); position: relative; isolation: isolate; overflow: hidden; block-size: clamp(15rem, 20vw, 18rem); border-radius: 0.75rem; background: light-dark(var(--dusk), #2b1f4a); }
/* A strip above the work */
.scene.slim { --land: 8.5rem; block-size: 10.5rem; }
.land { position: absolute; inset-block-end: 0; inset-inline: 0; block-size: var(--land); }
.art { z-index: -1; }
.art > * { position: absolute; }
.hills, .ground { inset: 0; inline-size: 100%; block-size: 100%; }
.sun { position: absolute; z-index: -1; inset-inline-end: 12%; top: 16%; inline-size: clamp(7rem, 13vw, 11rem); aspect-ratio: 1; border-radius: 50%; background: light-dark(var(--saffron), var(--sand)); }
.far { fill: light-dark(var(--pomegranate), #6b2358); }
.near { fill: light-dark(var(--turquoise), #0d6e73); }
.earth { fill: light-dark(var(--lake), #07424a); }
.road { fill: none; stroke: var(--sand); stroke-width: 7px; vector-effect: non-scaling-stroke; }
.wolf { left: 47.5%; top: 60%; inline-size: clamp(3.2rem, 7vw, 5.5rem); translate: -50% -78%; fill: var(--ink); }
.eyes { fill: var(--saffron); }
.tree { inline-size: clamp(1.1rem, 2.6vw, 2rem); translate: -50% -97%; fill: var(--leaf); }
.tree.small { scale: 0.7; transform-origin: bottom; translate: -50% -83%; }
.trunk { fill: var(--ink); }
.pumpkin { inline-size: clamp(3.2rem, 6vw, 4.6rem); translate: -50% -90%; }

.sky { padding: clamp(1rem, 2.5vw, 2rem); }
@media (max-width: 40rem) { .sun { top: 30%; } }
</style>
