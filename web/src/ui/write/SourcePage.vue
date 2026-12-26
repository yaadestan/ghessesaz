<script setup lang="ts">
import { ArrowRight, WandSparkles } from '@lucide/vue'
import { ref } from 'vue'
import { confirmed } from '../ask'
import { useStory } from '../stores/story'
import SourceEditor from './SourceEditor.vue'

/** The text that the script was read from. Reading it again replaces the lines, so the user is asked first. */
const emit = defineEmits<{ done: [] }>()
const story = useStory()
const text = ref(story.project.source)
async function read() {
  if (!(await confirmed('خط‌ها از روی این متن دوباره ساخته شوند؟', 'دوباره بخوان', 'تغییرهایی که در استودیو روی خط‌ها داده‌ای جای خودشان را به این متن می‌دهند. صدای نقش‌ها و خط‌هایی که عوض نشده‌اند می‌مانند، و با Ctrl+Z برمی‌گردد.'))) return
  await story.analyse(text.value)
  emit('done')
}
</script>

<template>
  <div class="page">
    <div class="heading"><h1>متن خام «{{ story.project.title }}»</h1><p>برای تغییرهای کوچک، در خود استودیو بنویس. این‌جا برای عوض‌کردن بخش‌های بزرگ است.</p></div>
    <SourceEditor v-model="text" label="متن خام قصه" />
    <div class="actions">
      <button type="button" class="primary" :disabled="!text.trim() || text === story.project.source" @click="read"><WandSparkles :size="20" aria-hidden="true" />خط‌ها را از نو بساز</button>
      <button type="button" class="bare" @click="emit('done')"><ArrowRight :size="20" aria-hidden="true" />برگرد به استودیو</button>
    </div>
  </div>
</template>
