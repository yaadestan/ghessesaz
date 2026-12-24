<script setup lang="ts">
import { AudioWaveform, FileAudio, LibraryBig, LocateFixed, Music, Sparkles, X } from '@lucide/vue'
import { computed, onMounted } from 'vue'
import { describedSounds, type DescribedSound } from '@/application/makeSounds'
import { seconds } from '@/domain/audio/signal'
import { level } from '@/domain/production/timeline'
import { SCORE_NAMES, useMenus } from '../desk/useMenus'
import { fa } from '../digits'
import { useDesk } from '../stores/desk'
import { useLibrary } from '../stores/library'
import { useSettings } from '../stores/settings'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import MakeRow from './MakeRow.vue'
import SoundMakerChoice from './SoundMakerChoice.vue'

/** Every sound and piece of music of the story in one list: hear it, make it, or go to its place. */
const { inStudio = false } = defineProps<{ inStudio?: boolean }>()
const settings = useSettings()
const sounds = useSounds()
const story = useStory()
const desk = useDesk()
const library = useLibrary()
onMounted(library.open)
const menus = useMenus()

const all = computed(() => describedSounds(story.project))
const scenes = computed(() => sounds.waiting.filter(({ score }) => !score))
const music = computed(() => sounds.waiting.filter(({ score }) => score))
const busy = computed(() => Boolean(sounds.working || sounds.loading))
/** Sounds that only this story has, such as those made before the library kept them by itself. */
const onlyHere = computed(() =>
  all.value.filter(({ name, made }) => made && !library.assets.some((asset) => asset.name === name && Math.abs(asset.seconds - seconds(made)) < 0.01)),
)
async function keepAll() {
  for (const { id, name, made, request } of onlyHere.value) await library.archive(made!, { name, kind: request.kind, credit: story.project.credits[id], ...(request.prompt && { prompt: request.prompt }) })
}
const ICONS = { effect: FileAudio, ambience: AudioWaveform, music: Music } as const
const kindOf = ({ score, request }: DescribedSound) => (score ? SCORE_NAMES[score] : request.kind === 'effect' ? `افکت، ${fa(request.seconds)} ثانیه` : 'زمینه')

function choose({ id, score }: DescribedSound) {
  const entry = story.project.entries.find((one) => one.id === id)
  if (score) void menus.musicFromLibrary(score)
  else if (entry?.kind === 'cue' || entry?.kind === 'ambience') void menus.soundFromLibrary(entry)
}
/** In the script and on the timeline, where the lanes of the sounds are often below the edge. */
function locate({ id, score }: DescribedSound) {
  if (!score) desk.choose(id, true)
  document.getElementById(`clip-${id}`)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
}
</script>

<template>
  <div class="sounds">
    <SoundMakerChoice />
    <div v-if="sounds.waiting.length" class="actions">
      <button v-if="scenes.length" type="button" :disabled="!settings.canMakeSounds || busy" @click="sounds.make(scenes)"><Sparkles :size="18" aria-hidden="true" />{{ fa(scenes.length) }} صدای مانده را بساز</button>
      <button v-if="music.length" type="button" :disabled="!settings.canMakeSounds || busy" @click="sounds.make(music)"><Music :size="18" aria-hidden="true" />{{ fa(music.length) }} آهنگ را بساز</button>
      <button v-if="music.length" type="button" class="bare" :disabled="busy" @click="story.forgetMusicNotes()"><X :size="18" aria-hidden="true" />آهنگ نمی‌خواهم</button>
    </div>
    <button v-if="onlyHere.length" type="button" class="start" @click="keepAll"><LibraryBig :size="18" aria-hidden="true" />{{ fa(onlyHere.length) }} صدای این قصه را در کتابخانه هم نگه دار</button>
    <p v-if="library.error" class="warn" role="alert">{{ library.error }}</p>
    <p v-if="sounds.loading" role="status">{{ sounds.loading }}</p>
    <p v-if="sounds.error" class="warn" role="alert">{{ sounds.error }}</p>
    <ul>
      <MakeRow v-for="one in all" :key="one.id" :name="one.name || kindOf(one)" :note="kindOf(one)" :icon="ICONS[one.request.kind]" :sound="one.made && { id: one.id, audio: level(one.made) }" :state="sounds.working === one.id ? 'working' : undefined" :makes="Boolean(one.request.prompt)" :disabled="!settings.canMakeSounds || busy" @make="sounds.make([one])">
        <template v-if="one.request.prompt" #detail><span class="quiet prompt" dir="ltr" :title="one.request.prompt">{{ one.request.prompt }}</span></template>
        <button type="button" class="icon" :aria-label="`${one.name}: از کتابخانه و اینترنت`" title="از کتابخانه و اینترنت" @click="choose(one)"><LibraryBig :size="18" aria-hidden="true" /></button>
        <button v-if="inStudio && (one.made || !one.score)" type="button" class="icon" :aria-label="`${one.name}: جایش را نشان بده`" title="جایش را نشان بده" @click="locate(one)"><LocateFixed :size="18" aria-hidden="true" /></button>
      </MakeRow>
    </ul>
  </div>
</template>

<style scoped>
.sounds { display: grid; gap: 0.9rem; min-inline-size: 0; }
.start { justify-self: start; }
.prompt { font-size: 0.8125rem; overflow: hidden; text-align: end; text-overflow: ellipsis; white-space: nowrap; }
.icon { flex: none; inline-size: 2.1rem; }
</style>
