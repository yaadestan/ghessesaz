<script setup lang="ts">
import { ref, watch } from 'vue'
import { WRITER_IDS, WRITERS } from '@/domain/story/writers'
import { useSettings } from '../stores/settings'

/** Which assistant writes inside the program, with the user's own key. */
const settings = useSettings()
const models = ref<string[]>([])
const looking = ref(false)
const problem = ref('')

let turn = 0
async function look() {
  const mine = ++turn
  models.value = []
  problem.value = ''
  const { chosen, keys } = settings.writers
  if (!settings.writerAddress.trim() || (WRITERS[chosen].keys && !keys[chosen]?.trim())) return
  looking.value = true
  try {
    const found = await settings.findModels()
    if (mine !== turn) return
    models.value = found
    if (!found.length) problem.value = 'این سرویس مدلی برای نوشتن ندارد.'
  } catch (error) {
    if (mine === turn) problem.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (mine === turn) looking.value = false
  }
}
watch(() => [settings.writers.chosen, settings.writers.address, settings.writers.keys[settings.writers.chosen]], look, { immediate: true })
</script>

<template>
  <div class="writer">
    <label>چه سرویسی؟<select v-model="settings.writers.chosen"><option v-for="id in WRITER_IDS" :key="id" :value="id">{{ WRITERS[id].name }}</option></select></label>
    <label v-if="settings.writers.chosen === 'other'">نشانی سرویس<input v-model.lazy="settings.writers.address" dir="ltr" type="url" placeholder="https://…/v1" /></label>
    <label v-if="settings.writers.chosen !== 'local'">
      <span>کلید API <a v-if="WRITERS[settings.writers.chosen].keys" :href="WRITERS[settings.writers.chosen].keys" target="_blank" rel="noopener">از این‌جا بگیر</a></span>
      <input v-model.lazy="settings.writers.keys[settings.writers.chosen]" type="password" dir="ltr" autocomplete="off" />
    </label>
    <label v-if="models.length">مدل<select v-model="settings.writers.models[settings.writers.chosen]" dir="ltr"><option v-for="id in models" :key="id" :value="id">{{ id }}</option></select></label>
    <p v-if="looking" class="quiet" role="status">مدل‌ها را می‌پرسم…</p>
    <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
    <p class="quiet">{{ settings.writers.chosen === 'local' ? 'Ollama باید روشن باشد. این درخواست بلند است؛ مدلی با context دست‌کم ۳۲ هزار token لازم است و مدل‌های کوچک فارسی خوبی نمی‌نویسند.' : 'کلید فقط در همین مرورگر می‌ماند و با متن قصه مستقیم به همان سرویس می‌رود. هزینه‌اش از حساب خودت کم می‌شود. روی کامپیوتر مشترک آن را وارد نکن.' }}</p>
  </div>
</template>

<style scoped>
.writer { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 0.75rem 1rem; }
label { display: grid; align-content: start; gap: 0.25rem; font-weight: 600; }
select, input { min-inline-size: 0; inline-size: 100%; font-weight: 400; }
p { grid-column: 1 / -1; font-size: 0.875rem; }
</style>
