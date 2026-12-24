<script setup lang="ts">
import { AudioWaveform, FileAudio, FileUp, LibraryBig, SlidersHorizontal, Sparkles } from '@lucide/vue'
import { computed, ref } from 'vue'
import { jobOf } from '@/application/makeSounds'
import { level } from '@/domain/production/timeline'
import type { Ambience, Cue } from '@/domain/story/story'
import { decode } from '@/infrastructure/audio/codec'
import { useMenus } from '../desk/useMenus'
import { useSoundEditor } from '../editor/soundEditor'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import { useSettings } from '../stores/settings'
import PlayButton from './PlayButton.vue'
import SecondsField from './SecondsField.vue'
import SoundMakerChoice from './SoundMakerChoice.vue'

/** A sound of the scene or a background: its description, and its file or the means to make it. */
const props = defineProps<{ entry: Cue | Ambience }>()
const story = useStory()
const sounds = useSounds()
const settings = useSettings()
const menus = useMenus()
const editor = useSoundEditor()
const sound = computed(() => story.project.cueSounds[props.entry.id])
const problem = ref('')
const value = (event: Event) => (event.target as HTMLInputElement).value

async function attach(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    problem.value = ''
    await story.setCueSound(props.entry.id, await decode(await file.arrayBuffer()))
  } catch {
    problem.value = 'این فایل صدا باز نشد. MP3 یا WAV بیاور.'
  }
  input.value = ''
}
</script>

<template>
  <div class="sound">
    <h2><component :is="entry.kind === 'cue' ? FileAudio : AudioWaveform" :size="22" aria-hidden="true" />{{ entry.kind === 'cue' ? 'صدای صحنه' : 'صدای زمینه' }}</h2>
    <label>نام<input :value="entry.label" :placeholder="entry.kind === 'cue' ? 'مثلاً: در زدن' : 'خالی: زمینهٔ قبلی این‌جا تمام می‌شود'" @change="story.editEntry<Cue | Ambience>(entry.id, { label: value($event).trim() })" /></label>
    <div v-if="entry.kind === 'cue'">طول <SecondsField :model-value="entry.seconds" label="طول صدا" :least="0.2" @update:model-value="story.editEntry<Cue>(entry.id, { seconds: $event })" /></div>
    <template v-if="entry.kind === 'cue' || entry.label">
      <label>توصیف انگلیسی، برای ساختن از روی توصیف<input :value="entry.prompt" dir="ltr" placeholder="describe the sound in English" @change="story.editEntry<Cue | Ambience>(entry.id, { prompt: value($event).trim() })" /></label>
      <div class="actions">
        <PlayButton v-if="sound" :id="entry.id" :sound="level(sound)" :label="`شنیدن ${entry.label}`" />
        <button type="button" :class="{ primary: !sound }" @click="menus.soundFromLibrary(entry)"><LibraryBig :size="18" aria-hidden="true" />از کتابخانه و اینترنت</button>
        <button type="button" :disabled="!entry.prompt || !settings.canMakeSounds || Boolean(sounds.working || sounds.loading)" @click="sounds.make([jobOf(entry)])"><Sparkles :size="18" aria-hidden="true" />{{ sounds.loading || (sounds.working === entry.id ? 'در حال ساخت…' : sound ? 'دوباره بساز' : 'بساز') }}</button>
        <button v-if="sound" type="button" @click="editor.open(entry.id)"><SlidersHorizontal :size="18" aria-hidden="true" />ویرایش صدا</button>
        <label class="button"><FileUp :size="18" aria-hidden="true" />{{ sound ? 'فایل دیگر' : 'فایل صدا' }}<input type="file" accept="audio/*" @change="attach" /></label>
      </div>
      <SoundMakerChoice v-if="entry.prompt" />
      <p v-if="sounds.error" class="warn" role="alert">{{ sounds.error }}</p>
    </template>
    <p v-if="story.project.credits[entry.id]" class="quiet">از {{ story.project.credits[entry.id]!.creator ?? 'سازندهٔ ناشناس' }}، {{ story.project.credits[entry.id]!.licence }}</p>
    <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
  </div>
</template>

<style scoped>
.sound { display: grid; gap: 0.9rem; }
h2 { display: flex; align-items: center; gap: 0.5rem; }
label:not(.button) { display: grid; gap: 0.25rem; font-weight: 600; }
label input:not([type='file']) { font-weight: 400; min-inline-size: 0; }
</style>
