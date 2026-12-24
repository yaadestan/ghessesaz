<script setup lang="ts">
import { X } from '@lucide/vue'
import { nextTick, useTemplateRef, watch } from 'vue'
import { useLibrary } from '../stores/library'
import LibraryView from './LibraryView.vue'

/** The library over the studio, to choose a sound for one place. */
const library = useLibrary()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
watch(() => library.wish, async (wish) => {
  await nextTick()
  if (wish && !dialog.value?.open) dialog.value?.showModal()
  if (!wish) dialog.value?.close()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="library-title" @cancel.prevent="library.wish?.answer(undefined)">
    <template v-if="library.wish">
      <header><h2 id="library-title">{{ library.wish.title }}</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="library.wish.answer(undefined)"><X :size="20" aria-hidden="true" /></button></header>
      <LibraryView :key="library.wish.title" class="view" />
    </template>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(78rem, calc(100vw - 1.5rem)); max-inline-size: none; block-size: min(52rem, calc(100dvh - 1.5rem)); max-block-size: none; padding: 1rem 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 0.75rem; }
dialog::backdrop { background: var(--veil); }
header { display: flex; align-items: center; justify-content: space-between; }
</style>
