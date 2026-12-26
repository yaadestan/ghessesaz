<script setup lang="ts">
import { RESTS } from '@/application/phrasing'
import type { RestStyle } from '@/domain/prosody/style'

/** How much the voices rest at the marks of the text. `usual` is there for one line, which may follow the whole story. */
defineProps<{ modelValue?: RestStyle; label: string; usual?: string }>()
const emit = defineEmits<{ 'update:modelValue': [style: RestStyle | undefined] }>()
</script>

<template>
  <div role="group" :aria-label="label">
    <button v-if="usual" type="button" class="choice" :aria-pressed="modelValue === undefined" @click="emit('update:modelValue', undefined)">{{ usual }}</button>
    <button v-for="({ name }, id) in RESTS" :key="id" type="button" class="choice" :aria-pressed="modelValue === id" @click="emit('update:modelValue', id)">{{ name }}</button>
  </div>
</template>

<style scoped>
div { display: flex; flex-wrap: wrap; gap: 0.35rem; }
button { padding-inline: 0.65rem; }
</style>
