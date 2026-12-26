<script setup lang="ts">
import { BookOpenText, EllipsisVertical, FolderOpen, FolderUp, Lightbulb, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import type { ProjectSummary } from '@/application/project'
import type { PromptWishes } from '@/domain/story/promptWishes'
import { unpack } from '@/infrastructure/storage/backupFile'
import { confirmed } from '../ask'
import PlayButton from '../components/PlayButton.vue'
import { openMenu } from '../menu/menu'
import { SAMPLES, type SampleStory } from '../samples'
import JourneyScene from '../scene/JourneyScene.vue'
import { useKeep } from '../stores/keep'
import DownloadApp from '../components/DownloadApp.vue'
import { usePronunciation } from '../stores/pronunciation'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import ModelSetup from './ModelSetup.vue'
import OnThisComputer from './OnThisComputer.vue'

/** Where every visit starts: a new story, one of the user's own, or a finished sample to learn from. */
const emit = defineEmits<{ begin: [from: PromptWishes['task']]; desk: [] }>()
const story = useStory()
const keep = useKeep()
const settings = useSettings()
const pronunciation = usePronunciation()
const problem = ref('')

async function open(id: string) {
  await story.open(id)
  if (story.project.id === id) emit('desk')
}
async function remove({ id, title }: ProjectSummary) {
  const what = keep.keeping ? 'از این مرورگر پاک می‌شود. نسخهٔ روی کامپیوتر در «پاک‌شده‌ها» می‌ماند.' : 'متن، صداها و برداشت‌هایش برای همیشه پاک می‌شوند.'
  if (await confirmed(`«${title}» پاک شود؟`, 'پاک کن', `${what} هر چه در کتابخانه است می‌ماند.`)) await story.remove(id)
}
const menu = (event: Event, item: ProjectSummary) => openMenu(event, item.title || 'قصهٔ بی‌نام', [{ items: [{ name: 'باز کن', icon: FolderOpen, run: () => open(item.id) }, { name: 'پاک کن', icon: Trash2, bad: true, run: () => remove(item) }] }])

/** A sample opens as a story of its own, with voices, so that nothing the user wrote is lost. */
async function openSample(sample: SampleStory) {
  if (await story.begin(sample.source, true)) emit('desk')
}
async function openBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  problem.value = ''
  try {
    const { project, dictionaries } = unpack(new Uint8Array(await file.arrayBuffer()), crypto.randomUUID())
    pronunciation.adopt(dictionaries)
    await story.restore(project)
    emit('desk')
  } catch (error) {
    problem.value = error instanceof Error ? error.message : String(error)
  }
}
const when = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div class="page home">
    <JourneyScene :way="0"><h1>متن قصه از تو،<br />نمایش رادیویی از ما</h1></JourneyScene>

    <ModelSetup v-if="settings.engineFound" />

    <section class="start" aria-label="شروع قصهٔ تازه">
      <button type="button" class="idea" @click="emit('begin', 'write')"><Lightbulb :size="30" aria-hidden="true" /><span><b>یک ایده دارم</b>قدم‌به‌قدم قصه‌اش می‌کنیم</span></button>
      <button type="button" class="text" @click="emit('begin', 'adapt')"><BookOpenText :size="30" aria-hidden="true" /><span><b>داستانم نوشته شده</b>بچسبان و ببر به استودیو</span></button>
    </section>

    <DownloadApp v-if="settings.engineAbsent" />

    <OnThisComputer v-if="keep.active" @desk="emit('desk')" />

    <div class="columns">
      <section class="panel" aria-labelledby="mine">
        <header><h2 id="mine">قصه‌های من</h2><label class="button bare"><FolderUp :size="18" aria-hidden="true" />باز کردن پشتیبان<input type="file" accept=".ghessesaz" @change="openBackup" /></label></header>
        <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
        <ul v-if="story.shelf.length">
          <li v-for="item in story.shelf" :key="item.id" @contextmenu="menu($event, item)">
            <button type="button" class="open" @click="open(item.id)"><b>{{ item.title || 'قصهٔ بی‌نام' }}</b><span class="quiet">{{ when.format(item.changedAt) }}</span></button>
            <button type="button" class="icon" aria-haspopup="menu" :aria-label="`کارهای «${item.title}»`" @click="menu($event, item)"><EllipsisVertical :size="18" aria-hidden="true" /></button>
          </li>
        </ul>
        <p v-else class="quiet">هر قصه‌ای بسازی همین‌جا، در همین {{ keep.keeping ? 'کامپیوتر' : 'مرورگر' }} می‌ماند.</p>
      </section>

      <section class="panel" aria-labelledby="samples">
        <header><h2 id="samples">نمونه‌ها</h2></header>
        <p class="quiet">با Pokka و صداهای آمادهٔ همین برنامه ساخته شده‌اند. بشنو، یا در استودیو باز کن و دست‌کاری‌اش کن.</p>
        <ul>
          <li v-for="sample in SAMPLES" :key="sample.id">
            <PlayButton :id="`sample-${sample.id}`" :sound="`samples/${sample.id}.mp3`" :label="`شنیدن «${sample.title}»`" />
            <button type="button" class="open" @click="openSample(sample)"><b>{{ sample.title }}</b><span class="quiet">{{ sample.about }}</span></button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home { max-inline-size: 78rem; }
h1 { font-size: clamp(1.9rem, 3.6vw, 3rem); line-height: 1.15; }
.start { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; }
.start button { justify-content: start; gap: 1rem; min-block-size: 5.5rem; padding: 0.75rem 1.5rem; border: 0; border-radius: 0.75rem; color: var(--ink); text-align: start; }
.start span { display: grid; line-height: 1.6; }
.start b { font: 1.6rem/1.3 'Lalezar', sans-serif; }
.idea { background: var(--saffron); }
.idea:hover:not(:disabled) { background: var(--pumpkin); }
.text { background: var(--dusk); }
.text:hover:not(:disabled) { background: var(--pumpkin); }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr)); gap: 1rem; align-items: start; }
.panel { padding: 1.25rem; }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; }
li { display: flex; align-items: center; gap: 0.6rem; }
li + li { border-block-start: 1px solid var(--line); }
.open { flex: 1; min-inline-size: 0; display: grid; justify-content: stretch; justify-items: start; gap: 0; padding: 0.55rem 0.5rem; border: 0; background: none; line-height: 1.7; text-align: start; }
.open b { max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.0625rem; }
</style>
