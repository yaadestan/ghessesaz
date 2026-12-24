<script setup lang="ts">
import { ArrowLeft, Check, FileAudio, PencilLine, Timer, X } from '@lucide/vue'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { isSpeech, type Cue, type Pause, type Speech } from '@/domain/story/story'
import { decode } from '@/infrastructure/audio/codec'
import { fa } from '../digits'
import { askText } from '../ask'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import { vFitText } from '../fitText'
import { MOOD_ICONS } from '../moodIcons'
import { useStory } from '../stores/story'

const emit = defineEmits<{ next: [] }>()
const story = useStory()
const NEW = '+'

const value = (event: Event) => (event.target as HTMLInputElement).value

async function assign(line: Speech, event: Event) {
  const select = event.target as HTMLSelectElement
  const speaker = select.value === NEW ? await askText('نام نقش تازه', 'اضافه کن') : select.value
  if (speaker) await story.editEntry<Speech>(line.id, { speaker, certain: true })
  else select.value = line.speaker
}
async function rename(character: string) {
  const name = await askText(`نام تازهٔ «${character}»`, 'عوض کن', character, 'در همهٔ قصه عوض می‌شود. اگر نام یک نقش دیگر را بنویسی، هر دو یکی می‌شوند.')
  if (name && name !== character) await story.rename(character, name)
}
async function attach(cue: Cue, event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (file) await story.setCueSound(cue.id, await decode(await file.arrayBuffer()))
}
</script>

<template>
  <div class="roles">
    <div class="heading">
      <h2>{{ story.guesses ? `گویندهٔ ${fa(story.guesses)} جمله را حدس زدم` : 'نقش همهٔ جمله‌ها پیدا شد' }}</h2>
      <p>{{ story.guesses ? 'جمله‌های زرد را نگاه کن و درستشان کن.' : 'اگر نقش، لحن یا متنی درست نیست، همین‌جا عوضش کن.' }}</p>
    </div>

    <ul class="cast" aria-label="نقش‌های قصه">
      <li v-for="name in story.characters" :key="name">
        <button type="button" :style="{ '--voice': inkOf(name, story.characters) }" :title="`تغییر نام ${name}`" @click="rename(name)">{{ name }}<PencilLine :size="16" aria-hidden="true" /></button>
      </li>
    </ul>

    <div v-if="story.misread.length" class="notice">
      <p>Pokka این کلمه‌ها را درست نمی‌خواند: <template v-for="(found, i) in story.misread" :key="found.word">{{ i ? '، ' : '' }}«{{ found.word }}» (به‌جایش «{{ found.use }}»)</template></p>
      <button type="button" @click="story.fixMisread()">همه را جایگزین کن</button>
    </div>

    <ol class="script">
      <li v-for="entry in story.project.entries" :key="entry.id" :class="[entry.kind, { guess: isSpeech(entry) && !entry.certain }]" :style="isSpeech(entry) ? { '--voice': inkOf(entry.speaker, story.characters) } : undefined">
        <template v-if="isSpeech(entry)">
          <div class="who">
            <select class="name" :value="entry.speaker" aria-label="گوینده" @change="assign(entry, $event)">
              <option v-for="name in story.characters" :key="name">{{ name }}</option>
              <option :value="NEW">نقش تازه…</option>
            </select>
            <span class="mood">
              <component :is="MOOD_ICONS[entry.mood]" :size="18" aria-hidden="true" />
              <select :value="entry.mood" aria-label="لحن" @change="story.editEntry<Speech>(entry.id, { mood: value($event) as Mood })">
                <option v-for="mood in MOOD_IDS" :key="mood" :value="mood">{{ MOODS[mood] }}</option>
              </select>
            </span>
          </div>
          <div class="words">
            <textarea v-fit-text :value="entry.text" rows="1" aria-label="متن جمله" @change="story.editEntry<Speech>(entry.id, { text: value($event) })" />
            <button v-if="!entry.certain" type="button" @click="story.editEntry<Speech>(entry.id, { certain: true })"><Check :size="18" aria-hidden="true" />همین درست است</button>
          </div>
        </template>
        <label v-else-if="entry.kind === 'pause'" class="aside"><Timer :size="18" aria-hidden="true" />سکوت<input type="number" inputmode="decimal" min="0" max="30" step="0.1" :value="entry.seconds" @change="story.editEntry<Pause>(entry.id, { seconds: Number(value($event)) })" />ثانیه</label>
        <div v-else class="aside">
          <FileAudio :size="18" aria-hidden="true" />{{ entry.label }}، {{ fa(entry.seconds) }} ثانیه
          <PlayButton v-if="story.project.cueSounds[entry.id]" :id="entry.id" :sound="story.project.cueSounds[entry.id]!" :label="`شنیدن ${entry.label}`" />
          <label class="button">{{ story.project.cueSounds[entry.id] ? 'فایل دیگر' : 'فایل صدا (اختیاری)' }}<input type="file" accept="audio/*" @change="attach(entry, $event)" /></label>
        </div>
        <button class="remove" type="button" aria-label="حذف این خط" title="حذف این خط" @click="story.removeEntry(entry.id)"><X :size="18" aria-hidden="true" /></button>
      </li>
    </ol>
    <div class="next"><button class="primary" type="button" :disabled="!story.characters.length" @click="emit('next')">برو سراغ صداها<ArrowLeft :size="20" aria-hidden="true" /></button></div>
  </div>
</template>

<style scoped>
.roles { display: grid; gap: 1.5rem; }
.cast { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.cast button { border-color: var(--voice); border-width: 2px; color: var(--voice); font-weight: 800; }
.script { background: var(--sheet); border-radius: 1rem; overflow: hidden; }
.script li { display: grid; grid-template-columns: 10rem 1fr 2.75rem; gap: 1rem; align-items: start; padding: 0.75rem 1.25rem; }
.script li + li { border-block-start: 1px solid var(--line); }
.script .guess { background: var(--saffron-pale); }
.who { display: grid; }
.who select { inline-size: 100%; padding: 0.1rem 0.25rem; border-color: transparent; background: transparent; }
.who select:hover { border-color: var(--line); }
.name { color: var(--voice); font-weight: 800; }
.mood { display: flex; align-items: center; color: var(--quiet); font-size: 0.9rem; }
.words { display: grid; gap: 0.5rem; justify-items: start; }
.words textarea { border-color: transparent; background: transparent; resize: none; field-sizing: content; font-size: 1.0625rem; padding: 0.1rem 0.5rem; }
.words textarea:hover { border-color: var(--line); }
.script .aside { grid-column: 1 / 3; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; color: var(--quiet); }
.aside input[type='number'] { inline-size: 5rem; }
.remove { border: 0; background: none; padding: 0; inline-size: 2.75rem; justify-content: center; color: var(--quiet); }
@media (pointer: fine) { .who select { min-block-size: 2rem; } }
@media (max-width: 40rem) {
  .script li { grid-template-columns: 1fr 2.75rem; gap: 0.25rem 0.5rem; padding: 0.75rem; }
  .who { grid-template-columns: 1fr 1fr; align-items: center; }
  .words { grid-column: 1 / -1; }
  .words textarea { inline-size: 100%; }
  .remove { grid-area: 1 / 2; }
  .script .aside { grid-column: 1; }
}
</style>
