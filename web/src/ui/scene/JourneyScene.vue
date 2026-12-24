<script setup lang="ts">
import { computed, useTemplateRef, type Component } from 'vue'
import { usePlayer } from '../player'
import PumpkinMark from './PumpkinMark.vue'
import { GROUND, ROAD_LINE, roadHeight, STOPS } from './road'
import { useRolling } from './useRolling'

export interface Stop {
  name: string
  icon: Component
  open: boolean
}

const props = defineProps<{ stops: readonly Stop[]; current?: number; /** Share of the last stretch that is behind us. */ progress: number; tall?: boolean }>()
const emit = defineEmits<{ go: [step: number] }>()
const { playing } = usePlayer()

const scene = useTemplateRef<HTMLElement>('scene')
const LAST = STOPS.length - 1
const target = computed(() => {
  const step = props.current ?? 0
  if (step < LAST) return STOPS[step]!
  return STOPS[LAST - 1]! + (STOPS[LAST]! - STOPS[LAST - 1]!) * (0.25 + 0.75 * props.progress)
})
const turnLength = () => (Math.PI * 64) / (scene.value?.clientWidth ?? 1200)
const { at, angle } = useRolling(() => target.value, turnLength, -0.08)

const along = (t: number) => ({ left: `${100 * (1 - t)}%`, top: `${roadHeight(t)}%` })
/** The wolf keeps an eye on the pumpkin. */
const gaze = computed(() => `translate(${Math.max(-3, Math.min(3, (0.5 - at.value) * 9))} 0)`)
</script>

<template>
  <div ref="scene" class="scene" :class="{ tall }">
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

    <nav class="land" aria-label="مرحله‌های ساخت قصه">
      <button v-for="(stop, i) in stops" :key="stop.name" type="button" :style="along(STOPS[i]!)" :disabled="!stop.open" :aria-current="current === i ? 'step' : undefined" @click="emit('go', i)">
        <component :is="stop.icon" :size="20" aria-hidden="true" />{{ stop.name }}
      </button>
    </nav>
  </div>
</template>

<style scoped>
.scene { --land: clamp(14.9rem, 24vw, 16rem); position: relative; isolation: isolate; overflow: hidden; block-size: var(--land); background: var(--dusk); transition: block-size 0.5s cubic-bezier(0.3, 0, 0.1, 1); }
.scene.tall { --land: clamp(16rem, 25vw, 19rem); block-size: clamp(24rem, 40vw, 31rem); }
.land { position: absolute; inset-block-end: 0; inset-inline: 0; block-size: var(--land); }
.art { z-index: -1; }
.art > * { position: absolute; }
.hills, .ground { inset: 0; inline-size: 100%; block-size: 100%; }
.sun { position: absolute; z-index: -1; inset-inline-end: 12%; top: 16%; inline-size: clamp(8rem, 19vw, 16rem); aspect-ratio: 1; border-radius: 50%; background: var(--saffron); }
.far { fill: var(--pomegranate); }
.near { fill: var(--turquoise); }
.earth { fill: var(--lake); }
.road { fill: none; stroke: var(--sand); stroke-width: 7px; vector-effect: non-scaling-stroke; }
.wolf { left: 47.5%; top: 60%; inline-size: clamp(3.2rem, 7vw, 5.5rem); translate: -50% -78%; fill: var(--ink); }
.eyes { fill: var(--saffron); }
.tree { inline-size: clamp(1.1rem, 2.6vw, 2rem); translate: -50% -97%; fill: var(--leaf); }
.tree.small { scale: 0.7; transform-origin: bottom; translate: -50% -83%; }
.trunk { fill: var(--ink); }
.pumpkin { inline-size: clamp(3.2rem, 6vw, 4.6rem); translate: -50% -90%; }

.sky { padding: 0.9rem clamp(1rem, 4vw, 3rem); }
nav button { position: absolute; translate: -50% 0; margin-block-start: 0.9rem; display: grid; justify-items: center; gap: 0.1rem; min-inline-size: 5rem; padding: 0.3rem 0.5rem; border: 0; border-radius: 0.6rem; background: none; color: #fff; font-weight: 600; }
nav button:hover:not(:disabled) { background: var(--ink); }
nav button[aria-current] { background: var(--saffron); color: var(--ink); font-weight: 800; }
nav button:disabled { opacity: 1; color: #a9d3d3; }
@media (max-width: 40rem) {
  nav button { min-inline-size: 4.4rem; padding-inline: 0.2rem; font-size: 0.875rem; }
  .sun { top: 30%; }
}
</style>
