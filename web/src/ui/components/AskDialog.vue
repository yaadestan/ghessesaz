<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import { question } from '../ask'

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const text = ref('')

watch(question, async (asked) => {
  if (!asked) return dialog.value?.close()
  text.value = asked.text ?? ''
  await nextTick()
  dialog.value?.showModal()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="question" @cancel.prevent="question?.answer(undefined)">
    <form v-if="question" @submit.prevent="question.answer(text)">
      <h2 id="question">{{ question.title }}</h2>
      <p v-if="question.detail">{{ question.detail }}</p>
      <input v-if="question.text !== undefined" v-model="text" aria-labelledby="question" autofocus />
      <div class="actions">
        <button class="primary" type="submit">{{ question.action }}</button>
        <button type="button" @click="question.answer(undefined)">نه، برگرد</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(28rem, calc(100vw - 2rem)); padding: 1.5rem; border: 0; border-radius: 1rem; background: var(--sheet); color: var(--ink); }
dialog::backdrop { background: rgb(59 15 58 / 0.6); }
dialog[open] { animation: arrive 0.25s cubic-bezier(0.2, 0, 0, 1); }
@keyframes arrive { from { opacity: 0; translate: 0 1rem; } }
form { display: grid; gap: 1rem; }
h2 { font-size: 1.25rem; }
</style>
