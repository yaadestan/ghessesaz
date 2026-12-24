<script setup lang="ts">
import { AudioWaveform, CircleHelp, ClipboardPaste, Copy, FileAudio, FileUp, Scissors, Timer, UserRound, UserRoundPen } from '@lucide/vue'
import { computed, nextTick, ref, shallowRef, useTemplateRef } from 'vue'
import { addLine, mark, type Marks, type Selection } from '@/domain/story/markup'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { charactersOf, NARRATOR } from '@/domain/story/story'
import { textOf, type TextPart } from '@/infrastructure/storage/textFile'
import { askText } from '../ask'
import { fa } from '../digits'
import { openMenu, type Section } from '../menu/menu'
import { MOOD_ICONS } from '../moodIcons'

/** The written story. Who speaks and how is set by selecting and pressing a button; nobody has to learn the marks. */
defineProps<{ label: string; placeholder?: string }>()
const text = defineModel<string>({ required: true })
const area = useTemplateRef<HTMLTextAreaElement>('area')
const characters = computed(() => [...new Set([NARRATOR, ...charactersOf(parseScript(text.value, () => ''))])])

const selection = (): Selection => ({ text: text.value, from: area.value!.selectionStart, to: area.value!.selectionEnd })
/** Through the browser's own editing, so that Ctrl+Z works. */
async function put(next: Selection) {
  const box = area.value!
  box.focus()
  box.select()
  if (!document.execCommand('insertText', false, next.text)) text.value = next.text
  await nextTick()
  box.setSelectionRange(next.from, next.to)
}
const set = (by: Marks) => put(mark(selection(), by))
const add = (line: string) => put(addLine(selection(), line))
async function newSpeaker() {
  const speaker = await askText('نام نقش تازه', 'اضافه کن')
  if (speaker) await set({ speaker })
}
const speakers = (): Section[] => [{ items: characters.value.map((name) => ({ name, icon: UserRound, run: () => set({ speaker: name }) })) }, { items: [{ name: 'نقش تازه…', icon: UserRoundPen, run: newSpeaker }] }]
const additions = [
  { name: 'سکوت', icon: Timer, run: () => add('~ 1') },
  { name: 'صدای صحنه', icon: FileAudio, run: async () => {
    const what = await askText('چه صدایی؟', 'بگذار', 'صدای در')
    if (what) await add(`* ${what} | 3`)
  } },
  { name: 'صدای زمینه', icon: AudioWaveform, run: async () => {
    const what = await askText('زمینه چه باشد؟', 'بگذار', 'جنگل')
    if (what) await add(`& ${what}`)
  } },
]
const cut = async (keep: boolean) => {
  const { from, to } = selection()
  await navigator.clipboard.writeText(text.value.slice(from, to))
  if (!keep) document.execCommand('delete')
}
function menu(event: MouseEvent) {
  const { from, to } = selection()
  openMenu(event, from === to ? 'این خط' : 'متن انتخاب‌شده', [
    { items: [{ name: 'گوینده', icon: UserRound, sections: speakers }] },
    { title: 'لحن', row: true, items: MOOD_IDS.map((mood) => ({ name: MOODS[mood], icon: MOOD_ICONS[mood], run: () => set({ mood }) })) },
    { title: 'بعد از این خط بگذار', items: additions },
    { items: [
      { name: 'کپی', icon: Copy, keys: 'Ctrl C', disabled: from === to, run: () => cut(true) },
      { name: 'برش', icon: Scissors, keys: 'Ctrl X', disabled: from === to, run: () => cut(false) },
      { name: 'چسباندن', icon: ClipboardPaste, keys: 'Ctrl V', run: async () => document.execCommand('insertText', false, await navigator.clipboard.readText().catch(() => '')) },
    ] },
  ])
}
const problem = ref('')
async function load(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  problem.value = ''
  try {
    const parts = textOf(new Uint8Array(await file.arrayBuffer()))
    if (parts.length === 1) text.value = parts[0]!.text
    else chapters.value = parts
  } catch (reason) {
    problem.value = reason instanceof Error ? reason.message : String(reason)
  }
}
/** The parts of a book, when it has several; one of them becomes the story. */
const chapters = shallowRef<TextPart[]>([])
function take(part: TextPart) {
  text.value = part.text
  chapters.value = []
}
defineExpose({ focus: () => area.value?.focus() })
</script>

<template>
  <div class="editor">
    <div class="bar" role="toolbar" aria-label="نشانه‌گذاری متن">
      <button type="button" class="bare" aria-haspopup="menu" title="بخشی از متن را انتخاب کن و بگو چه کسی می‌گویدش" @pointerdown.prevent @click="openMenu($event, 'چه کسی می‌گوید؟', speakers())"><UserRound :size="18" aria-hidden="true" />گوینده</button>
      <i />
      <button v-for="mood in MOOD_IDS" :key="mood" type="button" class="icon" :aria-label="`لحن ${MOODS[mood]}`" :title="`لحن ${MOODS[mood]}`" @pointerdown.prevent @click="set({ mood })"><component :is="MOOD_ICONS[mood]" :size="19" aria-hidden="true" /></button>
      <i />
      <button v-for="{ name, icon, run } in additions" :key="name" type="button" class="icon" :aria-label="name" :title="name" @pointerdown.prevent @click="run"><component :is="icon" :size="19" aria-hidden="true" /></button>
      <span class="space" />
      <label class="button bare"><FileUp :size="18" aria-hidden="true" />فایل متن، Word یا EPUB<input type="file" accept=".txt,.md,.docx,.epub,text/plain" @change="load" /></label>
    </div>
    <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
    <fieldset v-if="chapters.length" class="chapters"><legend>این کتاب {{ fa(chapters.length) }} بخش دارد. کدام را بیاورم؟</legend><button v-for="(part, i) in chapters" :key="i" type="button" @click="take(part)">{{ part.title }}</button><button type="button" class="bare" @click="chapters = []">هیچ‌کدام</button></fieldset>
    <textarea ref="area" v-model="text" :aria-label="label" :placeholder="placeholder" spellcheck="false" @contextmenu="menu" />
    <details>
      <summary><CircleHelp :size="18" aria-hidden="true" />نشانه‌ها یعنی چه؟</summary>
      <p class="quiet">لازم نیست یادشان بگیری؛ دکمه‌های بالا و کلیک راست خودشان می‌گذارند. متن ساده هم کافی است.</p>
      <dl>
        <dt><code>گرگ (عصبانی): وایسا ببینم!</code></dt><dd>نقش، لحن و حرف</dd>
        <dt><code>~ 1.5</code></dt><dd>یک و نیم ثانیه سکوت</dd>
        <dt><code>* صدای در | 3</code></dt><dd>صدای صحنه، سه ثانیه</dd>
        <dt><code>&amp; جنگل</code></dt><dd>صدای زمینه از این‌جا</dd>
        <dt><code># یادداشت</code></dt><dd>خوانده نمی‌شود</dd>
        <dt><code>گرگ: [laughs] سلام!</code></dt><dd>تگ بازی، فقط برای ElevenLabs</dd>
        <dt><code>@ گرگ | deep, rough voice</code></dt><dd>صدای یک نقش چطور باشد</dd>
        <dt><code>@ گرگ (عصبانی) | وایسا ببینم!</code></dt><dd>متن نمونه‌صدای آن لحن</dd>
        <dt><code>% شروع | آهنگ جنگل | 12 | playful santur</code></dt><dd>آهنگ شروع، زیر قصه یا پایان</dd>
      </dl>
    </details>
  </div>
</template>

<style scoped>
.editor { display: grid; gap: 0.5rem; min-inline-size: 0; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.1rem; padding: 0.25rem; border-radius: 0.6rem; background: var(--hover); }
i { inline-size: 1px; block-size: 1.4rem; margin-inline: 0.3rem; background: var(--quiet); opacity: 0.4; }
.space { flex: 1; }
.bar button:hover:not(:disabled), .bar .button:hover { background: var(--surface); }
.chapters { display: flex; flex-wrap: wrap; gap: 0.35rem; max-block-size: 14rem; overflow-y: auto; border: 0; }
.chapters legend { margin-block-end: 0.35rem; }
textarea { min-block-size: clamp(16rem, 46dvh, 34rem); padding: 1rem 1.25rem; font-size: 1.0625rem; line-height: 2.1; }
summary { font-weight: 400; text-decoration: none; color: var(--quiet); }
dl { display: grid; grid-template-columns: auto 1fr; gap: 0.35rem 1rem; margin-block-start: 0.5rem; }
@media (max-width: 40rem) { dl { grid-template-columns: 1fr; } }
</style>
