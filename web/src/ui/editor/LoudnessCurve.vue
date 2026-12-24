<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { curveThrough, REACH, type CurvePoint } from '@/domain/audio/curve'
import { exact } from '../digits'

/** The loudness of a sound as a line over its wave. A click on the line puts a point there, dragging a point bends the line, and dragging the line itself moves all of it. */
const props = defineProps<{ points: readonly CurvePoint[]; /** What the whole sound is louder, in dB. */ gain: number; length: number }>()
const emit = defineEmits<{ add: [point: CurvePoint]; move: [index: number, point: CurvePoint]; remove: [index: number]; gain: [decibels: number] }>()

const COLUMNS = 160
const STARTS = 4 // pixels
const SPAN = REACH.most - REACH.least
const box = shallowRef<Element>()
const held = shallowRef<{ index?: number; x: number; y: number; moved: boolean; point?: CurvePoint; by: number }>()

const top = (decibels: number) => (100 * (REACH.most - Math.max(REACH.least, Math.min(REACH.most, decibels)))) / SPAN
const base = computed(() => props.gain + (held.value && held.value.index === undefined ? held.value.by : 0))
const now = computed(() => props.points.map((point, i) => (held.value?.index === i && held.value.point ? held.value.point : point)))
const shown = computed(() => now.value.flatMap((point, index) => (point.at >= -0.001 && point.at <= props.length + 0.001 ? [{ ...point, index }] : [])))
const path = computed(() => {
  const at = curveThrough(now.value)
  return `M${Array.from({ length: COLUMNS + 1 }, (_, i) => `${i} ${top(base.value + at((i / COLUMNS) * props.length)).toFixed(2)}`).join('L')}`
})
const say = (decibels: number) => (decibels <= REACH.least ? 'بی‌صدا' : decibels > 0 ? `+${exact(decibels)}` : decibels < 0 ? `−${exact(-decibels)}` : '۰')

function grab(event: PointerEvent, index?: number) {
  if (event.button) return
  const target = event.currentTarget as Element
  box.value = target.closest('.curve')!
  target.setPointerCapture(event.pointerId)
  held.value = { index, x: event.clientX, y: event.clientY, moved: false, by: 0 }
}
function pull({ clientX, clientY, shiftKey }: PointerEvent) {
  const now = held.value
  if (!now || (!now.moved && Math.hypot(clientX - now.x, clientY - now.y) < STARTS)) return
  const { width, height } = box.value!.getBoundingClientRect()
  const by = Math.round(-((clientY - now.y) / height) * SPAN * 2) / 2
  const from = now.index === undefined ? undefined : props.points[now.index]
  const point = from && { at: Math.max(0, Math.min(props.length, from.at + (shiftKey ? 0 : ((clientX - now.x) / width) * props.length))), gain: within(from.gain + by) }
  held.value = { ...now, moved: true, by, ...(point && { point }) }
}
const within = (gain: number) => Math.max(REACH.least, Math.min(REACH.most, gain + props.gain)) - props.gain
function drop(event: PointerEvent) {
  const last = held.value
  held.value = undefined
  if (!last) return
  if (last.index !== undefined) return last.point && emit('move', last.index, last.point)
  if (last.moved) return last.by && emit('gain', props.gain + last.by)
  const { left, width } = box.value!.getBoundingClientRect()
  const at = Math.max(0, Math.min(props.length, ((event.clientX - left) / width) * props.length))
  emit('add', { at, gain: curveThrough(props.points)(at) })
}
function press(event: KeyboardEvent, index: number) {
  const { at, gain } = props.points[index]!
  const step = event.shiftKey ? 4 : 1
  const moves: Record<string, () => void> = {
    ArrowUp: () => emit('move', index, { at, gain: within(gain + step / 2) }),
    ArrowDown: () => emit('move', index, { at, gain: within(gain - step / 2) }),
    ArrowLeft: () => emit('move', index, { at: Math.max(0, at - step * 0.02), gain }),
    ArrowRight: () => emit('move', index, { at: Math.min(props.length, at + step * 0.02), gain }),
    Delete: () => emit('remove', index),
    Backspace: () => emit('remove', index),
  }
  if (!moves[event.key]) return
  event.preventDefault()
  event.stopPropagation()
  moves[event.key]!()
}
</script>

<template>
  <span class="curve" dir="ltr">
    <svg :viewBox="`0 0 ${COLUMNS} 100`" preserveAspectRatio="none" aria-hidden="true">
      <path class="line" :d="path" />
      <path class="hold" :d="path" @pointerdown.stop="grab" @pointermove.stop="pull" @pointerup.stop="drop" @pointercancel="held = undefined" @click.stop @dblclick.stop><title>کلیک: نقطهٔ تازه. کشیدن: بلندی همه‌اش.</title></path>
    </svg>
    <span v-for="{ at, gain: height, index } in shown" :key="index" class="point" role="slider" tabindex="0" aria-orientation="vertical" :aria-label="`نقطهٔ بلندی در ثانیهٔ ${exact(at)}`" :aria-valuenow="height + base" :aria-valuemin="REACH.least" :aria-valuemax="REACH.most" :aria-valuetext="say(height + base)"
      :style="{ left: `${(100 * at) / Math.max(0.001, length)}%`, top: `${top(height + base)}%` }" title="بکش؛ دوبار کلیک یا Delete: حذف نقطه" @pointerdown.stop="grab($event, index)" @pointermove.stop="pull" @pointerup.stop="drop" @pointercancel="held = undefined" @click.stop @dblclick.stop="emit('remove', index)" @keydown="press($event, index)" />
    <output v-if="held?.moved" :style="{ left: `${held.point ? (100 * held.point.at) / length : 50}%`, top: `${top(base + (held.point?.gain ?? 0))}%` }">{{ say(base + (held.point?.gain ?? 0)) }}</output>
  </span>
</template>

<style scoped>
.curve { position: absolute; inset: 0; pointer-events: none; }
svg { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; overflow: visible; }
path { fill: none; vector-effect: non-scaling-stroke; }
.line { stroke: var(--curve, var(--pomegranate)); stroke-width: 2px; }
.hold { stroke: transparent; stroke-width: 12px; pointer-events: stroke; cursor: copy; touch-action: none; }
.point { position: absolute; inline-size: 13px; block-size: 13px; margin: -6.5px; border: 2px solid var(--curve, var(--pomegranate)); border-radius: 50%; background: #fff; pointer-events: auto; cursor: grab; touch-action: none; }
.point::after { content: ''; position: absolute; inset: -8px; }
.point:hover, .point:focus-visible { background: var(--curve, var(--pomegranate)); outline: 2px solid #fff; }
.point:active { cursor: grabbing; }
output { position: absolute; z-index: 2; translate: -50% 0.7rem; padding: 0 0.4rem; border-radius: 0.3rem; background: var(--ink); color: #fff; font-size: 0.75rem; white-space: nowrap; }
</style>
