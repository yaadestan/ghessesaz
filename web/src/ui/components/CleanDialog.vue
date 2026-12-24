<script setup lang="ts">
import { Check, Sparkles, X } from '@lucide/vue'
import { nextTick, useTemplateRef, watch } from 'vue'
import { fa } from '../digits'
import { useCleaner } from '../stores/cleaner'
import { useSettings } from '../stores/settings'
import AccountCredit from './AccountCredit.vue'
import PlayButton from './PlayButton.vue'
import StudioKey from './StudioKey.vue'

/** Voice Isolator: noise and music out of a recording, heard before and after. */
const cleaner = useCleaner()
const settings = useSettings()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')

watch(() => cleaner.subject, async (now) => {
  if (!now) return dialog.value?.close()
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="clean" @cancel.prevent="cleaner.close()">
    <div v-if="cleaner.subject" class="body">
      <header><h2 id="clean">پاک کردن نویز و آهنگ</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="cleaner.close()"><X :size="20" aria-hidden="true" /></button></header>
      <p><b>{{ cleaner.subject.title }}</b></p>
      <p class="quiet">ElevenLabs (Voice Isolator) فقط صدای گوینده را نگه می‌دارد. {{ cleaner.subject.note }}</p>
      <StudioKey v-if="!settings.elevenLabsKey.trim()" />
      <AccountCredit v-else />
      <p class="row"><PlayButton id="clean-before" :sound="cleaner.subject.sound" label="شنیدن پیش از پاک کردن" /><span>پیش از پاک کردن</span></p>
      <p v-if="cleaner.cleaned" class="row"><PlayButton id="clean-after" :sound="cleaner.cleaned" label="شنیدن پس از پاک کردن" /><span>پس از پاک کردن</span></p>
      <p v-if="cleaner.busy" role="status">در حال پاک کردن…</p>
      <p v-if="cleaner.error" class="warn" role="alert">{{ cleaner.error }}</p>
      <div class="actions">
        <button v-if="cleaner.cleaned" type="button" class="primary" @click="cleaner.keep()"><Check :size="18" aria-hidden="true" />همین پاک‌شده را بگذار</button>
        <button v-else type="button" class="primary" :disabled="cleaner.busy || !settings.elevenLabsKey.trim()" @click="cleaner.run()"><Sparkles :size="18" aria-hidden="true" />پاک کن (حدود {{ fa(cleaner.cost) }} واحد)</button>
        <button type="button" @click="cleaner.close()">{{ cleaner.cleaned ? 'نه، همان قبلی بماند' : 'بستن' }}</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(32rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 1rem); padding: 1rem 1.25rem 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
.body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.85rem; }
header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
h2 { font-size: 1.35rem; }
.icon { flex: none; inline-size: 2.75rem; min-block-size: 2.75rem; }
.row { display: flex; align-items: center; gap: 0.6rem; }
.actions button { min-block-size: 2.75rem; }
</style>
