<script setup lang="ts">
import MarkdownText from './MarkdownText.vue'
import { VERSIONS } from './texts'
</script>

<template>
  <div class="page">
    <header class="heading"><h1>تغییرات</h1><p>هر نسخه چه چیزی را بهتر کرد؛ تازه‌ترین بالاست.</p></header>
    <article v-for="({ title, blocks }, i) in VERSIONS" :key="title" class="panel">
      <h2>نسخهٔ {{ title }}<span v-if="!i">تازه‌ترین</span></h2>
      <MarkdownText :blocks="blocks" />
    </article>
  </div>
</template>

<style scoped>
.page { max-inline-size: 56rem; }
h1 { font-size: clamp(1.9rem, 3.6vw, 2.8rem); }
article { display: grid; gap: 0.75rem; padding: clamp(1rem, 3vw, 1.75rem); }
h2 { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
h2 span { padding: 0.1rem 0.7rem; border-radius: 1rem; background: var(--saffron); color: var(--ink); font: 700 0.8125rem/1.8 'Vazirmatn', sans-serif; }
</style>
