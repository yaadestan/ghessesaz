<script setup lang="ts">
import { AudioWaveform, CircleHelp, FileText, House, Keyboard, Redo2, Search, SearchCheck, SlidersHorizontal, Undo2, UsersRound } from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import AgentButton from '../agent/AgentButton.vue'
import ChangerDialog from '../components/ChangerDialog.vue'
import ImproveDialog from '../components/ImproveDialog.vue'
import SameVoiceDialog from '../components/SameVoiceDialog.vue'
import ThemeButton from '../components/ThemeButton.vue'
import VoiceBrowser from '../components/VoiceBrowser.vue'
import FinishDialog from '../finish/FinishDialog.vue'
import PumpkinMark from '../scene/PumpkinMark.vue'
import { stored } from '../stored'
import { useChanger } from '../stores/changer'
import { useDesk, type Pane } from '../stores/desk'
import { useImprove } from '../stores/improve'
import { useKeep } from '../stores/keep'
import { useRecorder } from '../stores/recorder'
import { useReview } from '../stores/review'
import { useSameVoice } from '../stores/sameVoice'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useVoices } from '../stores/voices'
import SoundEditor from '../editor/SoundEditor.vue'
import { useSoundEditor } from '../editor/soundEditor'
import TimelinePanel from '../timeline/TimelinePanel.vue'
import CastPanel from './CastPanel.vue'
import ExportMenu from './ExportMenu.vue'
import FindDialog from './FindDialog.vue'
import ReviewDialog from './ReviewDialog.vue'
import ScriptPanel from './ScriptPanel.vue'
import { useShortcuts } from './shortcuts'
import ShortcutsDialog from './ShortcutsDialog.vue'
import SubjectPanel from './SubjectPanel.vue'

/** The studio: the script in the light, with its cast, its settings and its sound around it. Nothing of the work is on another page. */
const emit = defineEmits<{ home: []; source: []; guide: [] }>()
const story = useStory()
const desk = useDesk()
const keep = useKeep()
const review = useReview()
const timeline = stored('ghessesaz-timeline-size', { open: true, height: 350 })
const dialog = useTemplateRef<InstanceType<typeof ShortcutsDialog>>('dialog')
const PANES: Record<Pane, [string, typeof FileText]> = { cast: ['نقش‌ها', UsersRound], script: ['متن', FileText], subject: ['تنظیم', SlidersHorizontal], timeline: ['تایم‌لاین', AudioWaveform] }

const fold = () => (timeline.value.open = !timeline.value.open)
const finder = useTemplateRef<InstanceType<typeof FindDialog>>('finder')
const ways = { home: () => emit('home'), source: () => emit('source'), guide: () => emit('guide'), shortcuts: () => dialog.value?.show(), fold }
const press = useShortcuts({ help: ways.shortcuts, fold, find: () => finder.value?.show() })
onMounted(() => addEventListener('keydown', press))

/** A story always has a name: an emptied field shows the one it had. */
function retitle(field: HTMLInputElement) {
  story.retitle(field.value)
  field.value = story.project.title
}

onBeforeUnmount(() => {
  removeEventListener('keydown', press)
  // With the browser's back button the page goes while a dialog is open: what it was about must not stay chosen, nor the microphone on.
  for (const open of [useImprove(), useSameVoice(), useChanger(), useVoices(), useSoundEditor()]) open.close()
  review.open = useSound().finishing = false
  useRecorder().drop()
})

const LEAST = 220 // pixels
const pulling = ref(false)
function pull(event: PointerEvent) {
  if (event.type === 'pointerdown') {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    pulling.value = timeline.value.open = true
  } else if (pulling.value) resize(innerHeight - event.clientY)
}
const resize = (to: number) => (timeline.value.height = Math.round(Math.max(LEAST, Math.min(innerHeight * 0.7, to))))
</script>

<template>
  <div class="desk" :data-pane="desk.pane" :style="{ '--timeline': timeline.open ? `${timeline.height}px` : 'auto' }">
    <header class="top booth">
      <button type="button" class="bare home" title="همهٔ قصه‌ها" @click="emit('home')"><PumpkinMark class="mark" /><House :size="18" aria-hidden="true" /><span>قصه‌ها</span></button>
      <input class="title" :value="story.project.title" aria-label="نام قصه" title="نام قصه" @change="retitle($event.target as HTMLInputElement)" @keydown.enter="($event.target as HTMLInputElement).blur()" />
      <span v-if="keep.keeping && keep.state === 'failed'" class="warn unsaved" role="alert" :title="keep.problem">روی کامپیوتر ذخیره نشد</span>
      <span v-else class="quiet saved" role="status">{{ story.saving ? 'در حال ذخیره…' : keep.keeping && keep.state === 'saved' ? 'روی این کامپیوتر ذخیره شد' : 'ذخیره شد' }}</span>
      <span class="space" />
      <button type="button" class="find" title="جمله‌ها، نقش‌ها و همهٔ کارها (Ctrl + F)" @click="finder?.show()"><Search :size="18" aria-hidden="true" /><span>جست‌وجو</span></button>
      <button type="button" class="find review" title="جمله‌هایی که بهتر است بشنوی، و مکث‌ها (V)" :disabled="!story.chosen.size" @click="review.open = true"><SearchCheck :size="18" aria-hidden="true" /><span>مرور</span></button>
      <button type="button" class="icon" :disabled="!story.canUndo" aria-label="برگرداندن" title="برگرداندن (Ctrl + Z)" @click="story.undo()"><Undo2 :size="20" aria-hidden="true" /></button>
      <button type="button" class="icon" :disabled="!story.canRedo" aria-label="انجام دوباره" title="انجام دوباره (Ctrl + Y)" @click="story.redo()"><Redo2 :size="20" aria-hidden="true" /></button>
      <button type="button" class="icon wide" aria-label="میان‌برهای کیبورد" title="میان‌برهای کیبورد (?)" @click="dialog?.show()"><Keyboard :size="20" aria-hidden="true" /></button>
      <button type="button" class="icon wide" aria-label="راهنما" title="راهنما" @click="emit('guide')"><CircleHelp :size="20" aria-hidden="true" /></button>
      <AgentButton compact />
      <ThemeButton class="wide" />
      <ExportMenu />
    </header>

    <CastPanel class="cast" />
    <ScriptPanel class="script" @source="emit('source')" />
    <SubjectPanel class="subject" />
    <div v-if="timeline.open" class="edge" role="separator" aria-orientation="horizontal" aria-label="بلندی تایم‌لاین" tabindex="0" :aria-valuenow="timeline.height" @pointerdown="pull" @pointermove="pull" @pointerup="pulling = false" @keydown.up.prevent.stop="resize(timeline.height + 20)" @keydown.down.prevent.stop="resize(timeline.height - 20)" />
    <TimelinePanel class="time" :open="timeline.open || desk.pane === 'timeline'" @fold="fold" />

    <nav class="tabs booth" aria-label="بخش‌های استودیو">
      <button v-for="([name, icon], id) in PANES" :key="id" type="button" :class="id" :aria-pressed="desk.pane === id" @click="desk.pane = id"><component :is="icon" :size="20" aria-hidden="true" />{{ name }}</button>
    </nav>
    <ShortcutsDialog ref="dialog" />
    <FindDialog ref="finder" :ways="ways" />
    <ReviewDialog />
    <SameVoiceDialog />
    <ImproveDialog />
    <ChangerDialog />
    <VoiceBrowser />
    <FinishDialog />
    <SoundEditor />
  </div>
</template>

<style scoped>
.desk { display: grid; block-size: 100dvh; overflow: hidden; grid-template: 'top top top' auto 'cast script subject' minmax(0, 1fr) 'edge edge edge' auto 'time time time' var(--timeline) / 17rem minmax(0, 1fr) 24rem; }
.top { grid-area: top; border-block-end: 1px solid var(--line); display: flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.75rem; }
.home { gap: 0.4rem; }
.mark { inline-size: 1.7rem; }
.title { min-inline-size: 4rem; max-inline-size: 24rem; field-sizing: content; border-color: transparent; background: none; font: 1.25rem 'Lalezar', sans-serif; text-overflow: ellipsis; }
.title:hover, .title:focus { background: var(--field); }
.saved, .unsaved { font-size: 0.8125rem; white-space: nowrap; }
.space { flex: 1; }
@media (max-width: 83.99rem) { .find span { display: none; } }
@media (max-width: 61.99rem) { .saved, .home span { display: none; } .title { flex: 0 1 auto; } }
/* The search finds it too, and it is offered when the story is made. */
@media (max-width: 30rem) { .review { display: none; } .find { padding-inline: 0.75rem; border-color: transparent; background: none; } }
.cast { grid-area: cast; border-inline-end: 1px solid var(--line); }
.script { grid-area: script; }
.subject { grid-area: subject; min-inline-size: 0; border-inline-start: 1px solid var(--line); }
.time { grid-area: time; }
.edge { grid-area: edge; block-size: 6px; background: var(--line); cursor: ns-resize; touch-action: none; }
.edge:hover, .edge:focus-visible { background: var(--pumpkin); outline: none; }
.tabs { grid-area: tabs; display: none; }
.tabs button { flex: 1; flex-direction: column; gap: 0; min-block-size: 3.4rem; padding: 0.2rem; border: 0; border-radius: 0; background: none; font-size: 0.8125rem; }
.tabs [aria-pressed='true'] { color: var(--accent); box-shadow: inset 0 3px 0 var(--accent); }

@media (max-width: 83.99rem) and (min-width: 48rem) {
  .desk { grid-template: 'top top' auto 'script side' minmax(0, 1fr) 'edge edge' auto 'time time' var(--timeline) / minmax(0, 1fr) 21rem; }
  .cast, .subject { grid-area: side; }
  .subject { padding-block-start: 3.6rem; }
  .cast { padding-block-start: 3.6rem; }
  .desk:not([data-pane='subject']) .subject, .desk[data-pane='subject'] .cast { display: none; }
  /* The two side panels share one place */
  .tabs { display: flex; grid-area: side; align-self: start; z-index: 1; }
  .tabs button { flex-direction: row; gap: 0.4rem; min-block-size: 2.8rem; }
  .tabs .script, .tabs .timeline { display: none; }
}
@media (max-width: 47.99rem) {
  .desk { grid-template: 'top' auto 'main' minmax(0, 1fr) 'time' auto 'tabs' auto / minmax(0, 1fr); }
  .cast, .script, .subject { grid-area: main; border: 0; }
  .desk:not([data-pane='cast']) > .cast, .desk:not([data-pane='script']) > .script, .desk:not([data-pane='subject']) > .subject { display: none; }
  .desk[data-pane='timeline'] { grid-template: 'top' auto 'time' minmax(0, 1fr) 'tabs' auto / minmax(0, 1fr); }
  .desk:not([data-pane='timeline']) :deep(:is(.view, .tools, .overview, .look)) { display: none; }
  .tabs { display: flex; }
  .edge, .wide, .saved, .home span, .home svg:last-of-type { display: none; }
  .top { padding-inline: 0.4rem; }
  .title { flex: 1; }
}
</style>
