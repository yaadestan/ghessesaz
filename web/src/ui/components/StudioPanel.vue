<script setup lang="ts">
import { FolderDown, Music, Play, Square, Trash2 } from '@lucide/vue'
import { computed, ref, shallowRef } from 'vue'
import { exportStory, joinCommand } from '@/application/exportStory'
import { RATE, seconds, type Samples } from '@/domain/audio/signal'
import { leadOf, type Clip } from '@/domain/production/timeline'
import { archive } from '@/infrastructure/audio/archive'
import { decode } from '@/infrastructure/audio/codec'
import { inkOf } from '../colours'
import { fa } from '../digits'
import { download } from '../download'
import { usePlayer } from '../player'
import { useStory } from '../stores/story'
import CopyButton from './CopyButton.vue'

const props = defineProps<{ clips: readonly Clip[]; mixed: Samples; fileName: string }>()
const story = useStory()
const { playing, time, play, stop } = usePlayer()

const PIXELS = 36 // a second
const BAR = 4
const HEIGHT = 56

const chosenId = ref<string>()
const chosen = computed(() => props.clips.find((clip) => clip.id === chosenId.value) ?? props.clips[0])
const problem = shallowRef('')
const music = computed(() => story.project.music)
const lead = computed(() => leadOf(music.value))
const length = computed(() => seconds(props.mixed) * PIXELS)
const startOf = (clip: Clip) => clip.start / RATE + lead.value

const drawn = new WeakMap<Samples, string>()
/** The loudness of a clip as bars, drawn once for each sound. */
function wave(sound: Samples): string {
  const known = drawn.get(sound)
  if (known) return known
  const size = Math.round((BAR / PIXELS) * RATE)
  let path = ''
  for (let at = 0, x = BAR / 2; at < sound.length; at += size, x += BAR) {
    let top = 0
    for (let i = at; i < Math.min(sound.length, at + size); i++) top = Math.max(top, Math.abs(sound[i]!))
    const half = Math.max(1, Math.min(1, top * 1.3) * (HEIGHT / 2 - 4))
    path += `M${x} ${HEIGHT / 2 - half}V${HEIGHT / 2 + half}`
  }
  drawn.set(sound, path)
  return path
}

const number = (event: Event) => Number((event.target as HTMLInputElement).value)

async function addMusic(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    problem.value = ''
    await story.setMusic({ name: file.name, sound: await decode(await file.arrayBuffer()), gain: 0 })
  } catch {
    problem.value = 'این فایل صدا باز نشد. MP3 یا WAV بیاور.'
  }
}
const exportAll = async () => download(await archive(exportStory(props.clips, music.value)), `${props.fileName}.zip`)
</script>

<template>
  <section class="studio" aria-labelledby="studio">
    <div class="heading">
      <h2 id="studio">استودیو</h2>
      <p>روی هر تکه بزن تا فاصله و بلندی‌اش را تنظیم کنی. تغییرها همان لحظه در قصه می‌آیند.</p>
    </div>

    <div class="tape" tabindex="0" role="group" aria-label="نوار قصه">
      <div class="track" :style="{ inlineSize: `${length}px` }">
        <button v-for="clip in clips" :key="clip.id" type="button" :aria-pressed="clip.id === chosen?.id" :aria-label="`${clip.speaker ?? 'صدای صحنه'}: ${clip.label}`" :title="clip.label"
          :style="{ insetInlineStart: `${startOf(clip) * PIXELS}px`, inlineSize: `${seconds(clip.sound) * PIXELS}px`, '--voice': clip.speaker ? inkOf(clip.speaker, story.characters) : 'var(--lake)' }" @click="chosenId = clip.id">
          <svg :height="HEIGHT" width="100%" aria-hidden="true"><path :d="wave(clip.sound)" /></svg>
          <span>{{ clip.speaker ?? clip.label }}</span>
        </button>
        <div v-if="music" class="music" :title="music.name"><Music :size="14" aria-hidden="true" />{{ music.name }}</div>
        <i v-if="playing === 'story'" class="head" :style="{ insetInlineStart: `${time * PIXELS}px` }" />
      </div>
    </div>

    <div v-if="chosen" class="controls">
      <p><b :style="{ color: chosen.speaker && inkOf(chosen.speaker, story.characters) }">{{ chosen.speaker ?? 'صدای صحنه' }}</b> {{ chosen.label }}</p>
      <label>سکوت پیش از این: {{ fa(chosen.gap) }} ثانیه<input type="range" min="0" max="4" step="0.1" :value="chosen.gap" @change="story.edit(chosen.id, { gap: number($event) })" /></label>
      <label>بلندی: {{ fa(story.project.edits[chosen.id]?.gain ?? 0) }} دسی‌بل<input type="range" min="-12" max="6" step="1" :value="story.project.edits[chosen.id]?.gain ?? 0" @change="story.edit(chosen.id, { gain: number($event) })" /></label>
      <button v-if="playing === 'story'" type="button" @click="stop()"><Square :size="18" aria-hidden="true" />توقف</button>
      <button v-else type="button" @click="play('story', mixed, Math.max(0, startOf(chosen) - 0.5))"><Play :size="18" aria-hidden="true" />پخش از این‌جا</button>
    </div>

    <div class="actions">
      <label class="button"><Music :size="18" aria-hidden="true" />{{ music ? 'موسیقی دیگر' : 'موسیقی زیر صدا' }}<input type="file" accept="audio/*" @change="addMusic" /></label>
      <template v-if="music">
        <label>بلندی موسیقی<input type="range" min="-12" max="12" step="1" :value="music.gain" @change="story.setMusic({ ...music, gain: number($event) })" /></label>
        <button type="button" class="bare" aria-label="حذف موسیقی" title="حذف موسیقی" @click="story.setMusic(undefined)"><Trash2 :size="18" aria-hidden="true" /></button>
      </template>
    </div>
    <p v-if="problem" class="warn" role="alert">{{ problem }}</p>

    <details>
      <summary>ادامهٔ کار در برنامهٔ دیگر یا با ffmpeg</summary>
      <div class="export">
        <p>همهٔ تکه‌ها با فاصله‌ها و بلندی‌هایی که تنظیم کرده‌ای در یک فایل ZIP می‌آیند. برای Audacity، Reaper و مانند آن‌ها تکه‌ها را پشت سر هم بگذار. اگر ffmpeg داری، <code>join.bat</code> یا <code>join.sh</code> داخل ZIP را اجرا کن، یا خودت در همان پوشه بنویس:</p>
        <pre dir="ltr" tabindex="0">{{ joinCommand(Boolean(music)) }}</pre>
        <div class="actions">
          <button type="button" @click="exportAll"><FolderDown :size="18" aria-hidden="true" />دانلود همهٔ فایل‌ها (ZIP)</button>
          <CopyButton :text="joinCommand(Boolean(music))" label="کپی دستور" />
        </div>
      </div>
    </details>
  </section>
</template>

<style scoped>
.studio, .export { display: grid; gap: 1rem; min-inline-size: 0; }
.tape { overflow-x: auto; padding: 0.75rem; border-radius: 1rem; background: var(--ink); }
.track { position: relative; block-size: 7.4rem; min-inline-size: 100%; }
.track button { position: absolute; inset-block-start: 0; display: block; min-block-size: 0; block-size: 5.2rem; padding: 0; overflow: hidden; border: 0; border-radius: 0.5rem; background: #fff; color: var(--voice); text-align: start; }
.track button[aria-pressed='true'] { background: var(--saffron); }
.track svg { display: block; }
.track path { stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; }
.track span { display: block; padding-inline: 0.4rem; font-size: 0.8rem; font-weight: 800; line-height: 1.5; white-space: nowrap; }
.music { position: absolute; inset-inline: 0; inset-block-end: 0; display: flex; align-items: center; gap: 0.4rem; block-size: 1.7rem; padding-inline: 0.6rem; border-radius: 0.5rem; background: var(--turquoise); color: var(--ink); font-size: 0.8rem; overflow: hidden; }
.head { position: absolute; inset-block: -0.4rem; inline-size: 3px; border-radius: 3px; background: var(--pumpkin); }
.controls { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 2rem; }
.controls p { flex-basis: 100%; }
label:not(.button) { display: grid; }
input[type='range'] { inline-size: min(16rem, 80vw); padding: 0; min-block-size: 2.75rem; }
pre { margin: 0; padding: 0.75rem 1rem; overflow-x: auto; border-radius: 0.5rem; background: var(--sheet); font: 0.875rem/1.7 Consolas, monospace; }
</style>
