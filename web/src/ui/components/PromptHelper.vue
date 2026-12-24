<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { DEFAULT_WISHES, scriptPrompt } from '@/domain/story/scriptPrompt'
import CopyButton from './CopyButton.vue'

const props = defineProps<{ story: string }>()
const emit = defineEmits<{ answer: [script: string] }>()
const wishes = reactive({ ...DEFAULT_WISHES })
const answer = ref('')
const prompt = computed(() => scriptPrompt(props.story, wishes))
</script>

<template>
  <section class="helper" aria-labelledby="helper">
    <h2 id="helper">بگذار دستیار هوشمند نمایشش کند</h2>
    <p>قصه را ساده بنویس؛ لازم نیست راوی، نقش یا لحن را مشخص کنی. دستیارهایی مثل ChatGPT، Claude و Gemini با این prompt خودشان می‌فهمند هر جمله را چه کسی و با چه لحنی می‌گوید.</p>
    <ol>
      <li>
        <fieldset>
          <legend>بالا چه نوشته‌ای؟</legend>
          <label><input v-model="wishes.task" type="radio" value="adapt" /> متن کامل قصه</label>
          <label><input v-model="wishes.task" type="radio" value="write" /> فقط یک ایده؛ قصه را خودش بنویسد</label>
        </fieldset>
        <fieldset>
          <legend>راوی</legend>
          <label><input v-model="wishes.narration" type="radio" value="free" /> هر جا لازم بود</label>
          <label><input v-model="wishes.narration" type="radio" value="always" /> حتماً داشته باشد</label>
          <label><input v-model="wishes.narration" type="radio" value="never" /> نداشته باشد</label>
        </fieldset>
        <fieldset>
          <legend>شروع برنامه (سلام و معرفی قصه)</legend>
          <label><input v-model="wishes.intro" type="radio" value="none" /> نداشته باشد</label>
          <label><input v-model="wishes.intro" type="radio" value="auto" /> خودش بنویسد</label>
          <label><input v-model="wishes.intro" type="radio" value="custom" /> خودم می‌گویم چطور باشد</label>
        </fieldset>
        <input v-if="wishes.intro === 'custom'" v-model="wishes.introWish" class="wish" aria-label="شروع برنامه چطور باشد" placeholder="مثلاً: به بچه‌های کلاس اول سلام کند و بگوید این‌جا رادیو قصه است" />
      </li>
      <li>
        <div class="actions">
          <CopyButton v-if="story.trim()" class="primary" :text="prompt" label="کپی prompt همراه قصه" />
          <strong v-else>اول قصه یا ایده‌ات را در کادر بالا بنویس.</strong>
        </div>
        <details v-if="story.trim()">
          <summary>دیدن prompt</summary>
          <pre dir="ltr" tabindex="0">{{ prompt }}</pre>
        </details>
      </li>
      <li>
        <label>آن را به دستیار بده و جوابش را این‌جا بگذار<textarea v-model="answer" rows="4" /></label>
        <button type="button" :disabled="!answer.trim()" @click="emit('answer', answer)">همین جواب را به‌جای متن بگذار</button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.helper { display: grid; gap: 0.75rem; padding: 1.5rem; border-radius: 1rem; background: var(--mist); }
ol { display: grid; gap: 1.25rem; padding-inline-start: 1.5rem; list-style: persian; }
li { padding-inline-start: 0.25rem; }
li::marker { font-weight: 800; color: var(--lake); }
li > * + * { margin-block-start: 0.5rem; }
fieldset { border: 0; display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
legend { float: inline-start; inline-size: 100%; }
.wish { inline-size: 100%; }
pre { max-block-size: 20rem; overflow: auto; margin: 0; padding: 1rem; border-radius: 0.5rem; background: var(--sheet); white-space: pre-wrap; unicode-bidi: plaintext; font: 0.875rem/1.7 'Vazirmatn', sans-serif; }
</style>
