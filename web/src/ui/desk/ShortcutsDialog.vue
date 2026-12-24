<script setup lang="ts">
import { X } from '@lucide/vue'
import { useTemplateRef } from 'vue'
import { SHORTCUTS } from './shortcuts'

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
defineExpose({ show: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" aria-labelledby="shortcuts" @click.self="dialog?.close()">
    <div class="inside">
      <header><h2 id="shortcuts">میان‌برهای کیبورد</h2><button type="button" class="icon" aria-label="بستن" @click="dialog?.close()"><X :size="20" aria-hidden="true" /></button></header>
      <p class="quiet">کیبورد فارسی باشد یا انگلیسی، فرقی نمی‌کند. همهٔ این‌ها با ماوس هم انجام می‌شود: روی هر جمله، صدا یا نقش کلیک راست کن.</p>
      <div class="groups">
        <section v-for="[title, keys] in SHORTCUTS" :key="title">
          <h3>{{ title }}</h3>
          <dl><template v-for="[key, what] in keys" :key="key"><dt dir="ltr"><kbd v-for="part in key.split(' ')" :key="part">{{ part }}</kbd></dt><dd>{{ what }}</dd></template></dl>
        </section>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(58rem, calc(100vw - 2rem)); max-block-size: calc(100dvh - 2rem); padding: 0; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
.inside { display: grid; gap: 0.75rem; padding: 1.5rem; }
header { display: flex; justify-content: space-between; }
.groups { columns: 22rem; column-gap: 2.5rem; }
section { break-inside: avoid; margin-block-end: 1.25rem; }
dl { display: grid; grid-template-columns: 8.5rem 1fr; gap: 0.35rem 1rem; margin-block-start: 0.4rem; }
dt { display: flex; gap: 0.25rem; justify-content: end; }
</style>
