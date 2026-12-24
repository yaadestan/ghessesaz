<script setup lang="ts">
import { BookAudio, BookOpenText, Clapperboard, FileAudio, FileMusic, ImageUp, Sparkles, X } from '@lucide/vue'
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import { LOUDNESS, type Finish, type Loudness } from '@/application/project'
import { canMakeAudiobook } from '@/infrastructure/audio/m4b'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import type { Shape } from '@/infrastructure/video/storyVideo'
import { drawnCover, pictureCover } from './cover'

/** The last step before the file: its name, its picture and how loud it is. */
const story = useStory()
const sound = useSound()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const problem = ref('')
/** Not every browser can write the sound of an audiobook. */
const books = ref(true)
void canMakeAudiobook().then((can) => (books.value = can))
const NAMES: Record<Loudness, [name: string, detail: string]> = {
  podcast: ['پادکست و گوشی', 'هم‌اندازهٔ برنامه‌های دیگر، منفی ۱۶ LUFS'],
  night: ['آرام، برای وقت خواب', 'منفی ۲۳ LUFS'],
  mixed: ['همان‌طور که شنیدی', 'بدون تغییر'],
}
const change = (finish: Partial<Finish>) => story.change({ finish: { ...story.project.finish, ...finish } })
const value = (event: Event) => (event.target as HTMLInputElement).value

watch(() => sound.finishing, async (open) => {
  await nextTick()
  if (open) dialog.value?.showModal()
  else dialog.value?.close()
})
async function draw() {
  await change({ cover: await drawnCover(story.project.title, story.project.finish.author) })
}
async function bring(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  problem.value = ''
  try {
    await change({ cover: await pictureCover(file) })
  } catch {
    problem.value = 'این عکس باز نشد. JPG یا PNG بیاور.'
  }
}
const VIDEOS: Record<Shape, string> = { tall: 'عمودی، برای استوری', square: 'مربع', wide: 'افقی، برای یوتیوب و آپارات' }
function save(format: 'mp3' | 'm4b' | 'wav' | 'page' | 'video', shape?: Shape) {
  sound.finishing = false
  void sound.save(format, shape)
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="finish" @cancel.prevent="sound.finishing = false">
    <form v-if="sound.finishing" @submit.prevent="save('mp3')">
      <header><h2 id="finish">فایل قصه</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="sound.finishing = false"><X :size="20" aria-hidden="true" /></button></header>
      <div class="about">
        <figure>
          <img v-if="story.project.finish.cover" :src="story.project.finish.cover" alt="جلد قصه" />
          <span v-else class="empty quiet">بدون جلد</span>
        </figure>
        <div class="fields">
          <label>نام قصه<input :value="story.project.title" @change="story.retitle(value($event))" /></label>
          <label>نویسنده یا سازنده<input :value="story.project.finish.author" placeholder="اختیاری" @change="change({ author: value($event).trim() })" /></label>
          <div class="actions">
            <button type="button" @click="draw"><Sparkles :size="18" aria-hidden="true" />جلد آماده</button>
            <label class="button"><ImageUp :size="18" aria-hidden="true" />عکس خودم<input type="file" accept="image/*" @change="bring" /></label>
            <button v-if="story.project.finish.cover" type="button" class="bare" @click="change({ cover: undefined })">بدون جلد</button>
          </div>
          <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
        </div>
      </div>
      <fieldset>
        <legend>بلندی صدا</legend>
        <label v-for="(_, id) in LOUDNESS" :key="id" class="loud"><input type="radio" name="loudness" :value="id" :checked="story.project.finish.loudness === id" @change="change({ loudness: id })" /><span><b>{{ NAMES[id][0] }}</b> <span class="quiet">{{ NAMES[id][1] }}</span></span></label>
      </fieldset>
      <fieldset>
        <legend>صدای گوینده‌ها</legend>
        <label class="loud"><input type="checkbox" :checked="!story.project.finish.raw" @change="change({ raw: !($event.target as HTMLInputElement).checked })" /><span><b>پرداخت استودیویی</b> <span class="quiet">صداهای بم مزاحم گرفته می‌شود، رنگ صدای هر نقش در همهٔ جمله‌ها یکی و بلندی هجاها یکدست می‌شود. برای مقایسه خاموشش کن و گوش بده.</span></span></label>
      </fieldset>
      <p v-if="!sound.chapters.length" class="quiet">برای فصل‌بندی، روی یک جمله کلیک راست کن و «فصل تازه از این‌جا» را بزن. فصل‌ها در برنامه‌های پادکست دیده می‌شوند.</p>
      <p v-else>فصل‌ها: {{ sound.chapters.map(({ title }) => title).join('، ') }}</p>
      <div class="ways">
        <button type="submit" class="primary"><FileMusic :size="20" aria-hidden="true" />MP3</button>
        <button type="button" :disabled="!books" @click="save('m4b')"><BookAudio :size="20" aria-hidden="true" />کتاب صوتی (M4B)</button>
        <button type="button" @click="save('page')"><BookOpenText :size="20" aria-hidden="true" />صفحهٔ خواندنی و شنیدنی</button>
        <button type="button" @click="save('wav')"><FileAudio :size="20" aria-hidden="true" />WAV</button>
      </div>
      <p v-if="!books" class="warn">این مرورگر نمی‌تواند کتاب صوتی M4B بسازد (صدای AAC ندارد). با Chrome یا Edge به‌روز امتحان کن؛ MP3 هم فصل دارد.</p>
      <p v-else class="quiet">کتاب صوتی در برنامه‌های کتاب‌خوان گوشی باز می‌شود، با فصل‌ها و جلد، و یادش می‌ماند تا کجا شنیده‌ای.</p>
      <fieldset>
        <legend>ویدیو با جلد و زیرنویس (MP4)</legend>
        <div class="actions"><button v-for="(name, shape) in VIDEOS" :key="shape" type="button" @click="save('video', shape)"><Clapperboard :size="18" aria-hidden="true" />{{ name }}</button></div>
      </fieldset>
      <p class="quiet">صفحهٔ خواندنی یک فایل HTML است: متن هم‌زمان با صدا روشن می‌شود و در هر گوشی و کامپیوتری بدون اینترنت باز می‌شود.</p>
    </form>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(44rem, calc(100vw - 1.5rem)); max-block-size: calc(100dvh - 1.5rem); padding: 1.25rem 1.5rem 1.5rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
form { display: grid; gap: 1.1rem; }
header { display: flex; align-items: center; justify-content: space-between; }
.about { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 1.25rem; }
figure { margin: 0; aspect-ratio: 1; }
img, .empty { inline-size: 100%; block-size: 100%; border-radius: 0.75rem; }
.empty { display: grid; place-items: center; border: 2px dashed var(--quiet); }
.fields { display: grid; align-content: start; gap: 0.75rem; min-inline-size: 0; }
.fields > label { display: grid; gap: 0.25rem; font-weight: 700; }
.fields input { font-weight: 400; min-inline-size: 0; }
fieldset { display: grid; gap: 0.4rem; border: 0; }
.loud { display: flex; align-items: center; gap: 0.6rem; }
.ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: 0.6rem; }
.ways button { min-block-size: 3.25rem; }
@media (max-width: 36rem) { .about { grid-template-columns: 1fr; } figure { inline-size: 9rem; } }
</style>
