<script setup lang="ts">
import { X } from '@lucide/vue'
import { ref, useId } from 'vue'
import { tidyTags } from '@/domain/library/asset'

/** Tags as they are written: Enter or a comma ends one, Backspace takes the last one back. */
const props = defineProps<{ tags: readonly string[]; known: readonly string[] }>()
const emit = defineEmits<{ change: [tags: string[]] }>()
const text = ref('')
const id = useId()

function add() {
  const next = tidyTags([...props.tags, ...text.value.split(/[,،#]/u)])
  text.value = ''
  if (next.length !== props.tags.length) emit('change', next)
}
const typed = () => (/[,،]/u.test(text.value) || props.known.includes(text.value)) && add()
const back = () => !text.value && props.tags.length && emit('change', props.tags.slice(0, -1))
</script>

<template>
  <div class="tags">
    <button v-for="tag in tags" :key="tag" type="button" :aria-label="`برداشتن تگ ${tag}`" @click="emit('change', tags.filter((other) => other !== tag))">{{ tag }}<X :size="14" aria-hidden="true" /></button>
    <input v-model="text" :list="id" aria-label="تگ تازه" placeholder="تگ تازه…" @input="typed" @keydown.enter.prevent="add" @keydown.backspace="back" @blur="add" />
    <datalist :id="id"><option v-for="tag in known.filter((other) => !tags.includes(other))" :key="tag" :value="tag" /></datalist>
  </div>
</template>

<style scoped>
.tags { display: flex; flex-wrap: wrap; gap: 0.35rem; padding: 0.35rem; border: 1.5px solid var(--line); border-radius: 0.6rem; background: var(--field); }
.tags:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
button { min-block-size: 1.9rem; gap: 0.25rem; padding: 0 0.6rem; border: 0; background: var(--hover); }
input { flex: 1 1 6rem; min-inline-size: 5rem; min-block-size: 1.9rem; border: 0; outline: none; background: none; }
</style>
