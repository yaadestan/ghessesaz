<script setup lang="ts">
import InlineText from './InlineText.vue'
import type { Block } from './markdown'

defineProps<{ blocks: readonly Block[] }>()
</script>

<template>
  <div class="text">
    <template v-for="(block, i) in blocks" :key="i">
      <h3 v-if="block.kind === 'heading'" :id="block.id" tabindex="-1">{{ block.text }}</h3>
      <p v-else-if="block.kind === 'paragraph'"><InlineText :pieces="block.pieces" /></p>
      <ul v-else-if="block.kind === 'list'"><li v-for="(item, j) in block.items" :key="j"><InlineText :pieces="item" /></li></ul>
      <div v-else class="wide" tabindex="0" role="region" aria-label="جدول">
        <table>
          <thead><tr><th v-for="(cell, j) in block.head" :key="j" scope="col"><InlineText :pieces="cell" /></th></tr></thead>
          <tbody><tr v-for="(row, j) in block.rows" :key="j"><td v-for="(cell, k) in row" :key="k"><InlineText :pieces="cell" /></td></tr></tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.text { display: grid; gap: 0.75rem; min-inline-size: 0; }
h3 { margin-block-start: 1.25rem; scroll-margin-block-start: 5rem; }
h3:first-child { margin-block-start: 0; }
h3:focus { outline: none; }
p, li { max-inline-size: 78ch; }
ul { display: grid; gap: 0.5rem; list-style: disc; padding-inline-start: 1.25rem; }
li::marker { color: var(--pumpkin); }
.wide { overflow-x: auto; }
table { inline-size: 100%; border-collapse: collapse; }
th, td { padding: 0.55rem 0.75rem; border-block-end: 1px solid var(--line); text-align: start; vertical-align: top; }
</style>
