<script setup lang="ts">
import { BookA, CircleHelp, CodeXml, History, House, LibraryBig, Sparkles, Theater } from '@lucide/vue'
import { defineAsyncComponent, onMounted, ref } from 'vue'
import type { PromptWishes } from '@/domain/story/promptWishes'
import NewsDialog from './about/NewsDialog.vue'
import AgentButton from './agent/AgentButton.vue'
import { useAgent } from './agent/useAgent'
import AskDialog from './components/AskDialog.vue'
import CleanDialog from './components/CleanDialog.vue'
import ThemeButton from './components/ThemeButton.vue'
import DeskPage from './desk/DeskPage.vue'
import GuidePage from './GuidePage.vue'
import HomePage from './home/HomePage.vue'
import LibraryDialog from './library/LibraryDialog.vue'
import LibraryPage from './library/LibraryPage.vue'
import ContextMenu from './menu/ContextMenu.vue'
import { usePlayer } from './player'
import PronunciationPage from './pronunciation/PronunciationPage.vue'
import PumpkinMark from './scene/PumpkinMark.vue'
import { useKeep } from './stores/keep'
import { useLibrary } from './stores/library'
import { useSettings } from './stores/settings'
import { useStory } from './stores/story'
import NewStoryPage from './write/NewStoryPage.vue'
import SourcePage from './write/SourcePage.vue'

/** Pages to read; they are fetched when somebody wants them. */
const FeaturesPage = defineAsyncComponent(() => import('./about/FeaturesPage.vue'))
const ChangesPage = defineAsyncComponent(() => import('./about/ChangesPage.vue'))

const PAGES = ['home', 'new', 'desk', 'source', 'library', 'words', 'guide', 'features', 'changes'] as const
type Page = (typeof PAGES)[number]
const story = useStory()
const settings = useSettings()
const keep = useKeep()
const library = useLibrary()
const agent = useAgent()
const { playing, stop } = usePlayer()
const page = ref<Page>('home')
/** The page that the address asks for is there. */
const arrived = ref(false)
const begins = ref<PromptWishes['task']>('write')
const PLACES = { home: ['خانه', House], library: ['صداها', LibraryBig], words: ['تلفظ‌ها', BookA], features: ['امکانات', Sparkles], guide: ['راهنما', CircleHelp] } as const

function show(wanted: Page) {
  stop()
  // What was to be chosen in the library was for the page that is left.
  if (page.value !== wanted) library.wish?.answer(undefined)
  page.value = wanted
  if (location.hash.slice(1) !== wanted) location.hash = wanted
  scrollTo({ top: 0 })
}
/** The browser's back button works too. */
function follow() {
  const wanted = location.hash.slice(1) as Page
  const needsStory = wanted === 'desk' || wanted === 'source'
  show(PAGES.includes(wanted) && !(needsStory && !story.project.entries.length) ? wanted : 'home')
}
function begin(from: PromptWishes['task']) {
  begins.value = from
  show('new')
}
onMounted(async () => {
  addEventListener('hashchange', follow)
  await Promise.all([story.openLatest(), settings.findEngine()])
  follow()
  arrived.value = true
  if (!settings.engineFound) return
  void keep.start()
  void library.refreshFolder()
  agent.connect()
})
</script>

<template>
  <DeskPage v-if="page === 'desk'" @home="show('home')" @source="show('source')" @guide="show('guide')" />
  <div v-else class="shell">
    <header class="booth">
      <button type="button" class="brand" @click="show('home')"><PumpkinMark :singing="Boolean(playing)" />قصه‌ساز</button>
      <nav aria-label="بخش‌ها">
        <button v-for="([name, icon], id) in PLACES" :key="id" type="button" class="bare" :aria-label="name" :aria-current="page === id ? 'page' : undefined" @click="show(id)"><component :is="icon" :size="19" aria-hidden="true" /><span>{{ name }}</span></button>
      </nav>
      <AgentButton />
      <ThemeButton />
      <button v-if="page !== 'home' && story.project.entries.length" type="button" class="back" aria-label="استودیو" title="استودیو" @click="show('desk')"><Theater :size="19" aria-hidden="true" /><span>استودیو</span></button>
    </header>
    <main>
      <HomePage v-if="page === 'home'" @begin="begin" @desk="show('desk')" />
      <NewStoryPage v-else-if="page === 'new'" :key="begins" :from="begins" @done="show('desk')" />
      <SourcePage v-else-if="page === 'source'" @done="show('desk')" />
      <LibraryPage v-else-if="page === 'library'" />
      <PronunciationPage v-else-if="page === 'words'" />
      <FeaturesPage v-else-if="page === 'features'" @start="show('home')" @changes="show('changes')" />
      <ChangesPage v-else-if="page === 'changes'" />
      <GuidePage v-else @start="show('home')" />
    </main>
    <footer>
      <p>ساختهٔ <strong>سجاد ثروت‌جو</strong></p>
      <p class="quiet">قصه و صدایت در همین {{ keep.keeping ? 'کامپیوتر' : 'مرورگر' }} می‌ماند، مگر خودت سرویس دیگری را انتخاب کنی.</p>
      <button type="button" class="bare" @click="show('changes')"><History :size="18" aria-hidden="true" />تغییرات</button>
      <a class="button bare" href="https://github.com/yaadestan/ghessesaz"><CodeXml :size="18" aria-hidden="true" />کد برنامه در GitHub</a>
    </footer>
  </div>
  <div v-if="story.problem" class="trouble warn" role="alert"><p>{{ story.problem }}</p><button type="button" @click="story.project.entries.length ? story.save() : story.openLatest()">دوباره امتحان کن</button></div>
  <NewsDialog v-if="arrived && page === 'home'" @all="show('changes')" />
  <LibraryDialog />
  <AskDialog />
  <CleanDialog />
  <ContextMenu />
</template>

<style scoped>
.shell { display: flex; flex-direction: column; min-block-size: 100dvh; }
header { border-block-end: 1px solid var(--line); position: sticky; inset-block-start: 0; z-index: 10; display: flex; align-items: center; gap: 0.5rem 1.5rem; padding: 0.4rem var(--gutter); }
.brand { gap: 0.6rem; padding-inline: 0; border: 0; background: none; font: 1.6rem/1 'Lalezar', sans-serif; }
.brand:hover:not(:disabled) { background: none; color: var(--accent); }
.brand svg { inline-size: 2.2rem; }
nav { display: flex; flex: 1; }
[aria-current] { color: var(--accent); font-weight: 800; }
main { flex: 1; }
.trouble { position: fixed; inset-inline: var(--gutter); inset-block-end: 1rem; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; max-inline-size: 48rem; margin-inline: auto; padding: 0.75rem 1rem; border: 2px solid currentColor; border-radius: 0.75rem; background: var(--surface); box-shadow: var(--lifted); }
footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.25rem 2rem; padding: 1rem var(--gutter); border-block-start: 1px solid var(--line); font-size: 0.875rem; }
@media (max-width: 60rem) { header { column-gap: 0.5rem; } nav button { padding-inline: 0.5rem; } nav span { white-space: nowrap; } }
@media (min-width: 44.01rem) and (max-width: 60rem) { nav svg { display: none; } }
@media (max-width: 44rem) { nav span { display: none; } header { gap: 0.25rem; } nav { justify-content: end; } }
@media (max-width: 26rem) { header .back span, .brand svg, nav button:first-child { display: none; } .brand { font-size: 1.4rem; } header { gap: 0; } header :deep(button:not(.brand)) { min-inline-size: 2.4rem; padding-inline: 0.3rem; } }
</style>
