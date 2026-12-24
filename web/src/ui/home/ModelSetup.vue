<script setup lang="ts">
import { RotateCw } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import ProgressLine from '../components/ProgressLine.vue'
import { fa } from '../digits'
import { engineModelReady, engineModelThere } from '../services'

/** The first start of the program: its models are fetched at once, not when the first line is made. */
const state = ref<'here' | 'coming' | 'failed'>('here')
const share = ref(0)
const problem = ref('')

async function get() {
  state.value = 'coming'
  try {
    await engineModelReady((done) => (share.value = done))
    state.value = 'here'
  } catch (error) {
    problem.value = error instanceof Error ? error.message : String(error)
    state.value = 'failed'
  }
}
onMounted(async () => {
  if (!(await engineModelThere())) await get()
})
</script>

<template>
  <section v-if="state !== 'here'" class="panel setup" aria-labelledby="setup">
    <h2 id="setup">آماده‌سازی برای بار اول</h2>
    <template v-if="state === 'coming'">
      <p>مدل‌های ساختن صدا دانلود می‌شوند (حدود ۵۵۰ مگابایت، فقط یک بار). تا تمام شود، قصه‌ات را بنویس.</p>
      <ProgressLine :share="share" :label="`${fa(Math.round(share * 100))}٪ دانلود شده`" />
    </template>
    <template v-else>
      <p class="warn" role="alert">{{ problem }}</p>
      <button type="button" class="primary" @click="get"><RotateCw :size="18" aria-hidden="true" />ادامهٔ دانلود</button>
    </template>
  </section>
</template>

<style scoped>
.setup { display: grid; gap: 0.75rem; justify-items: start; padding: 1.25rem; }
.setup .progress { justify-self: stretch; }
</style>
