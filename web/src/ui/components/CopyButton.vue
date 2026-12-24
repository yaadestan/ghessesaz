<script setup lang="ts">
import { Check, Copy } from '@lucide/vue'
import { ref } from 'vue'

const props = defineProps<{ text: string; label: string }>()
const copied = ref(false)

async function copy() {
  await navigator.clipboard.writeText(props.text)
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}
</script>

<template>
  <button type="button" @click="copy"><component :is="copied ? Check : Copy" :size="18" aria-hidden="true" /><span aria-live="polite">{{ copied ? 'کپی شد' : label }}</span></button>
</template>
