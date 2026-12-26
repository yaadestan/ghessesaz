<script setup lang="ts">
import { ArrowLeft, History } from '@lucide/vue'
import MarkdownText from './MarkdownText.vue'
import { ABOUT } from './texts'

/** Everything the program can do and what it is made of, from the same text as README.md. */
const emit = defineEmits<{ start: []; changes: [] }>()
const idOf = (title: string) => `about-${title.replace(/[^\p{L}]+/gu, '-')}`
const CONTENTS = ABOUT.map(({ title, blocks }) => ({ title, id: idOf(title), inside: blocks.flatMap((block) => (block.kind === 'heading' ? [block] : [])) }))
/** The address after «#» names the page, so the contents cannot be plain links. */
function go(id: string) {
  const place = document.getElementById(id)
  place?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  place?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="page">
    <header class="heading">
      <h1>قصه‌ساز چه کارهایی می‌کند؟</h1>
      <p>متن قصه را می‌گیرد و نمایش رادیویی چندصدایی فارسی می‌سازد: رایگان، در مرورگر یا روی کامپیوتر خودت.</p>
      <div class="actions">
        <button type="button" class="primary" @click="emit('start')">شروع کن<ArrowLeft :size="20" aria-hidden="true" /></button>
        <button type="button" @click="emit('changes')"><History :size="18" aria-hidden="true" />تغییرات هر نسخه</button>
      </div>
    </header>
    <div class="body">
      <nav aria-label="فهرست این صفحه">
        <template v-for="{ title, id, inside } in CONTENTS" :key="id">
          <button type="button" class="bare part" @click="go(id)">{{ title }}</button>
          <button v-for="{ text, id: at } in inside" :key="at" type="button" class="bare" @click="go(at)">{{ text }}</button>
        </template>
      </nav>
      <div class="parts">
        <section v-for="{ title, blocks } in ABOUT" :key="title" class="panel" :aria-labelledby="idOf(title)">
          <h2 :id="idOf(title)" tabindex="-1">{{ title }}</h2>
          <MarkdownText :blocks="blocks" />
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.heading { gap: 0.75rem; padding-block: 1rem; }
h1 { font-size: clamp(1.9rem, 3.6vw, 2.8rem); }
.body { display: grid; grid-template-columns: 14rem minmax(0, 1fr); gap: 1.5rem; align-items: start; }
nav { position: sticky; inset-block-start: 4.5rem; display: grid; max-block-size: calc(100dvh - 6rem); overflow-y: auto; scrollbar-width: thin; }
nav button { justify-content: start; text-align: start; }
.part { font-weight: 800; }
.parts { display: grid; gap: 1.25rem; min-inline-size: 0; }
section { display: grid; gap: 1rem; padding: clamp(1rem, 3vw, 2rem); }
h2 { scroll-margin-block-start: 5rem; color: var(--accent); }
h2:focus { outline: none; }
@media (max-width: 60rem) { .body { grid-template-columns: minmax(0, 1fr); } nav { position: static; display: flex; flex-wrap: wrap; max-block-size: none; } }
</style>
