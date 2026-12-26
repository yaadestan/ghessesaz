<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import { nextTick, onMounted, ref, useTemplateRef } from 'vue'
import { stored } from '../stored'
import MarkdownText from './MarkdownText.vue'
import { VERSIONS } from './texts'

/** What is new, once for every visitor and version: it counts as seen as soon as it is shown. */
const emit = defineEmits<{ all: [] }>()
const [newest] = VERSIONS
const seen = stored('ghessesaz-news', { version: '' })
const open = ref(false)
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
onMounted(async () => {
  if (!newest || seen.value.version === newest.title) return
  seen.value.version = newest.title
  open.value = true
  await nextTick()
  dialog.value?.showModal()
})
function more() {
  dialog.value?.close()
  emit('all')
}
</script>

<template>
  <dialog v-if="open && newest" ref="dialog" aria-labelledby="news" @close="open = false" @click.self="dialog?.close()">
    <div class="inside">
      <h2 id="news"><Sparkles :size="24" aria-hidden="true" />تازه‌های نسخهٔ {{ newest.title }}</h2>
      <div class="scroll" tabindex="0" role="region" aria-label="تازه‌ها"><MarkdownText :blocks="newest.blocks" /></div>
      <div class="actions"><button type="button" class="primary" autofocus @click="dialog?.close()">فهمیدم</button><button type="button" @click="more">همهٔ تغییرات</button></div>
    </div>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(38rem, calc(100vw - 1.5rem)); padding: 0; }
.inside { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 1rem; max-block-size: calc(100dvh - 3rem); padding: 1.5rem; }
h2 { display: flex; align-items: center; gap: 0.6rem; }
h2 svg { flex: none; color: var(--pumpkin); }
.scroll { overflow-y: auto; scrollbar-width: thin; }
</style>
