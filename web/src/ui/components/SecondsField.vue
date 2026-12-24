<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { exact, numberIn } from '../digits'

/** A length of time: dragged to the side like on the timeline, typed, or changed with the arrow keys. It is told once, when the change is over. */
const props = defineProps<{ modelValue: number; label: string; least?: number; most?: number }>()
const emit = defineEmits<{ 'update:modelValue': [seconds: number] }>()
const PIXELS = 4 // for a step of the drag
const STEP = 0.05
const DRAG = 3 // pixels until a press is a drag

const field = useTemplateRef<HTMLInputElement>('field')
/** What is shown while it is dragged. */
const draft = ref<number>()
const shown = computed(() => exact(draft.value ?? props.modelValue))
const within = (seconds: number) => Math.round(Math.max(props.least ?? 0, Math.min(props.most ?? 60, seconds)) * 100) / 100

function set(seconds: number) {
  const next = within(seconds)
  if (next !== props.modelValue) emit('update:modelValue', next)
  if (field.value) field.value.value = exact(next)
}
function type() {
  const seconds = numberIn(field.value!.value)
  set(seconds ?? props.modelValue)
}
function key(event: KeyboardEvent) {
  const way = { ArrowUp: 1, ArrowDown: -1 }[event.key]
  if (way) {
    event.preventDefault()
    set((numberIn(field.value!.value) ?? props.modelValue) + way * (event.shiftKey ? 1 : event.altKey ? 0.01 : 0.1))
  } else if (event.key === 'Enter') field.value!.blur()
  else if (event.key === 'Escape') {
    field.value!.value = exact(props.modelValue)
    field.value!.blur()
  }
}

let pressed: { x: number; from: number } | undefined
function press(event: PointerEvent) {
  if (event.button || document.activeElement === field.value) return
  event.preventDefault() // a drag selects no text; a click without a drag starts to write
  pressed = { x: event.clientX, from: props.modelValue }
  field.value!.setPointerCapture(event.pointerId)
}
function move(event: PointerEvent) {
  if (!pressed) return
  const by = event.clientX - pressed.x
  if (draft.value !== undefined || Math.abs(by) > DRAG) draft.value = within(pressed.from + Math.round(by / PIXELS) * STEP)
}
function release() {
  if (!pressed) return
  pressed = undefined
  if (draft.value === undefined) {
    field.value!.focus()
    return field.value!.select()
  }
  const seconds = draft.value
  draft.value = undefined
  set(seconds)
}
const cancel = () => (pressed = draft.value = undefined)
</script>

<template>
  <span class="time"><input ref="field" type="text" role="spinbutton" inputmode="decimal" dir="ltr" autocomplete="off" :aria-label="`${label}، به ثانیه`" :aria-valuenow="draft ?? modelValue" :aria-valuemin="least ?? 0" :aria-valuemax="most ?? 60" title="بکش، بنویس، یا با ↑ و ↓ تغییر بده (Shift یک ثانیه، Alt یک‌صدم)" :value="shown" :class="{ dragged: draft !== undefined }" @change="type" @keydown="key" @pointerdown="press" @pointermove="move" @pointerup="release" @pointercancel="cancel" /> ثانیه</span>
</template>

<style scoped>
.time { display: inline-flex; align-items: center; gap: 0.35rem; white-space: nowrap; }
input { inline-size: 4rem; min-block-size: 2rem; padding: 0 0.4rem; border: 1px solid var(--line); border-radius: 0.5rem; font-weight: 800; text-align: center; cursor: ew-resize; touch-action: pan-y; }
input:hover, .dragged { border-color: var(--pumpkin); }
input:focus { cursor: text; }
@media (pointer: coarse) { input { min-block-size: 2.75rem; } }
</style>
