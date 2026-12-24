<script setup lang="ts">
import { FileUp, Sparkles, WandSparkles } from '@lucide/vue'
import { ref, watch } from 'vue'
import PlayButton from '../components/PlayButton.vue'
import PromptHelper from '../components/PromptHelper.vue'
import { SAMPLES, type SampleStory } from '../samples'
import { useStory } from '../stores/story'

const emit = defineEmits<{ next: [] }>()
const story = useStory()
const text = ref(story.project.source)
const helping = ref(false)
watch(() => story.project.id, () => (text.value = story.project.source))

async function analyse() {
  await story.analyse(text.value)
  emit('next')
}
async function load(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) text.value = await file.text()
}
/** A sample opens as a story of its own, with voices, so that nothing the user wrote is lost. */
async function open(sample: SampleStory) {
  story.start()
  await story.analyse(sample.source)
  await story.castWithStockVoices()
  emit('next')
}
function use(script: string) {
  text.value = script
  helping.value = false
}
</script>

<template>
  <div class="text">
    <form @submit.prevent="analyse">
      <label for="manuscript"><h2>قصه‌ات را این‌جا بنویس</h2></label>
      <textarea id="manuscript" v-model="text" rows="8" placeholder="یکی بود، یکی نبود…&#10;&#10;گرگ با عصبانیت گفت: «وایسا ببینم!»" />
      <div class="actions">
        <button class="primary" type="submit" :disabled="!text.trim()"><WandSparkles :size="20" aria-hidden="true" />نقش‌ها و لحن‌ها را پیدا کن</button>
        <label class="button"><FileUp :size="18" aria-hidden="true" />فایل متنی<input type="file" accept=".txt,text/plain" @change="load" /></label>
        <button type="button" :aria-expanded="helping" @click="helping = !helping"><Sparkles :size="18" aria-hidden="true" />کمک گرفتن از ChatGPT و مانند آن</button>
      </div>
      <details>
        <summary>می‌خواهم نقش و لحن را خودم بنویسم</summary>
        <dl>
          <dt><code>گرگ (عصبانی): وایسا ببینم!</code></dt>
          <dd>نقش، لحن و حرف</dd>
          <dt><code>~ 1.5</code></dt>
          <dd>یک و نیم ثانیه سکوت</dd>
          <dt><code>* صدای در | 3</code></dt>
          <dd>جای یک صدای صحنه، سه ثانیه</dd>
          <dt><code># یادداشت</code></dt>
          <dd>خوانده نمی‌شود</dd>
        </dl>
      </details>
    </form>

    <PromptHelper v-if="helping" :story="text" @answer="use" />

    <section aria-labelledby="samples">
      <h2 id="samples">اول چند نمونه بشنو</h2>
      <p>این‌ها را همین برنامه با صداهای آماده‌اش ساخته است. هر کدام را باز کن و مرحله‌به‌مرحله ببین.</p>
      <ul>
        <li v-for="sample in SAMPLES" :key="sample.id">
          <PlayButton :id="`sample-${sample.id}`" :sound="`samples/${sample.id}.mp3`" :label="`شنیدن «${sample.title}»`" />
          <div><h3>{{ sample.title }}</h3><p>{{ sample.about }}</p></div>
          <button type="button" @click="open(sample)">باز کن</button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.text, form { display: grid; gap: 1.25rem; }
.text { gap: 3rem; }
#manuscript { padding: 1.5rem clamp(1rem, 4vw, 2.5rem); border: 0; border-radius: 1rem; line-height: 2.3; font-size: 1.125rem; min-block-size: 14rem; box-shadow: 0 0 0 2px var(--line); }
#manuscript:focus { box-shadow: 0 0 0 3px var(--turquoise); outline: 0; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1.5rem; }
ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr)); gap: 0 2.5rem; margin-block-start: 0.75rem; }
li { display: flex; align-items: center; gap: 1rem; padding-block: 0.9rem; border-block-end: 2px solid var(--line); }
li div { flex: 1; }
li p { color: var(--quiet); line-height: 1.6; }
@media (max-width: 40rem) { dl { grid-template-columns: 1fr; } dd { margin-block-end: 0.75rem; } }
</style>
