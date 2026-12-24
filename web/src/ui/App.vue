<script setup lang="ts">
import { AudioLines, BookOpen, CircleHelp, Headphones, Plus, Trash2, UsersRound } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { confirmed } from './ask'
import AskDialog from './components/AskDialog.vue'
import GuidePage from './GuidePage.vue'
import { usePlayer } from './player'
import JourneyScene from './scene/JourneyScene.vue'
import PumpkinMark from './scene/PumpkinMark.vue'
import ProduceStep from './steps/ProduceStep.vue'
import RolesStep from './steps/RolesStep.vue'
import TextStep from './steps/TextStep.vue'
import VoicesStep from './steps/VoicesStep.vue'
import { useProduction } from './stores/production'
import { useSettings } from './stores/settings'
import { useStory } from './stores/story'

const story = useStory()
const settings = useSettings()
const production = useProduction()
const player = usePlayer()

const VIEWS = [TextStep, RolesStep, VoicesStep, ProduceStep]
const step = ref(0)
const reading = ref(false)
const stops = computed(() => {
  const read = story.project.entries.length > 0
  return [
    { name: 'متن', icon: BookOpen, open: true },
    { name: 'نقش‌ها', icon: UsersRound, open: read },
    { name: 'صداها', icon: AudioLines, open: read },
    { name: 'شنیدن', icon: Headphones, open: read },
  ]
})
const welcome = computed(() => step.value === 0 && !reading.value)

function go(to: number) {
  player.stop()
  step.value = to
  reading.value = false
  scrollTo({ top: 0 })
}
function begin() {
  story.start()
  go(0)
}
async function open(event: Event) {
  await story.open((event.target as HTMLSelectElement).value)
  go(0)
}
async function remove() {
  if (!(await confirmed(`«${story.project.title}» پاک شود؟`, 'پاک کن', 'متن، صداها و برداشت‌هایش برای همیشه پاک می‌شوند.'))) return
  await story.remove(story.project.id)
  go(0)
}

onMounted(() => Promise.all([story.openLatest(), settings.findEngine()]))
</script>

<template>
  <header>
    <JourneyScene :stops="stops" :current="reading ? undefined : step" :progress="production.share" :tall="welcome" @go="go">
      <div class="bar">
        <button class="brand" type="button" @click="go(0)"><PumpkinMark /><span :class="{ spare: story.shelf.length }">قصه‌ساز</span></button>
        <div class="shelf">
          <select v-if="story.shelf.length" :value="story.project.id" :disabled="production.running" aria-label="قصه‌های من" @change="open">
            <option v-if="!story.shelf.some((s) => s.id === story.project.id)" :value="story.project.id">قصهٔ تازه</option>
            <option v-for="item in story.shelf" :key="item.id" :value="item.id">{{ item.title }}</option>
          </select>
          <button v-if="story.project.entries.length" type="button" :disabled="production.running" title="قصهٔ تازه" @click="begin"><Plus :size="20" aria-hidden="true" /><span>قصهٔ تازه</span></button>
          <button v-if="story.project.entries.length" type="button" :disabled="production.running" title="پاک کردن این قصه" aria-label="پاک کردن این قصه" @click="remove"><Trash2 :size="20" aria-hidden="true" /></button>
          <button type="button" title="راهنما" :aria-pressed="reading" @click="reading = !reading"><CircleHelp :size="20" aria-hidden="true" /><span>راهنما</span></button>
        </div>
      </div>
      <h1 v-if="welcome">متن قصه از تو،<br />نمایش رادیویی از ما</h1>
    </JourneyScene>
  </header>
  <main>
    <GuidePage v-if="reading" @start="go(0)" />
    <component :is="VIEWS[step]" v-else :key="step" @next="go(step + 1)" />
  </main>
  <footer>
    <p>قصه و صدایت در همین مرورگر می‌ماند، مگر خودت ElevenLabs را انتخاب کنی.</p>
    <a href="https://github.com/yaadestan/ghessesaz">کد و مستندات در GitHub</a>
  </footer>
  <AskDialog />
</template>

<style scoped>
.bar { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.brand { display: flex; align-items: center; gap: 0.4rem; padding: 0; border: 0; background: none; font: 1.75rem/1 'Lalezar', sans-serif; }
.brand:hover:not(:disabled) { background: none; }
.brand svg { inline-size: 2.6rem; }
.shelf { display: flex; gap: 0.4rem; min-inline-size: 0; }
.shelf > * { border-color: var(--ink); background: var(--sheet); }
.shelf select { min-inline-size: 0; max-inline-size: 13rem; }
h1 { margin-block-start: clamp(1rem, 3vw, 2.25rem); font: clamp(2.4rem, 6.2vw, 5rem) / 1.12 'Lalezar', sans-serif; }
main { max-inline-size: 66rem; margin-inline: auto; padding: 2.5rem clamp(1rem, 4vw, 2rem) 4rem; }
footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem 2rem; padding: 1.5rem clamp(1rem, 4vw, 3rem); background: var(--ink); color: #fff; }
footer a { color: var(--saffron); }
@media (max-width: 48rem) {
  .shelf span { display: none; }
  .shelf select { max-inline-size: 9rem; }
}
@media (max-width: 30rem) { .brand .spare { position: absolute; clip-path: inset(50%); } .shelf button { padding-inline: 0.7rem; } }
</style>
