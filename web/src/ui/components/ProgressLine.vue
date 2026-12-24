<script setup lang="ts">
defineProps<{ share: number; label: string }>()
</script>

<template>
  <div class="progress" role="status">
    <span>{{ label }}</span>
    <progress :value="share" max="1" :aria-label="label" />
  </div>
</template>

<style scoped>
.progress { display: grid; gap: 0.25rem; font-weight: 600; }
progress { appearance: none; inline-size: 100%; block-size: 0.75rem; border: 0; border-radius: 1rem; background: var(--line); overflow: hidden; }
progress::-webkit-progress-bar { background: var(--line); }
progress::-webkit-progress-value { background: var(--pumpkin); transition: inline-size 0.4s; }
progress::-moz-progress-bar { background: var(--pumpkin); }
</style>
