<script setup lang="ts">
import { AudioLines, AudioWaveform, ChevronsRightLeft, Ear, Eraser, Minus, Pause, Play, Plus, Redo2, Repeat, RotateCcw, Rewind, Scissors, ScissorsLineDashed, SquareSplitHorizontal, Timer, Undo2, VolumeX, X } from '@lucide/vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { RATE, seconds, type Samples } from '@/domain/audio/signal'
import { PRESETS, type Colour, type Effects } from '@/domain/production/effects'
import { SPEEDS } from '@/domain/production/shaping'
import { level, SCORES, type Score } from '@/domain/production/timeline'
import SecondsField from '../components/SecondsField.vue'
import { SCORE_NAMES } from '../desk/useMenus'
import { exact } from '../digits'
import { usePlayer } from '../player'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { marks, timecode } from '../timeline/ruler'
import WaveShape from '../timeline/WaveShape.vue'
import LoudnessCurve from './LoudnessCurve.vue'
import { useSoundEditor } from './soundEditor'
import { GAIN, useSoundTools } from './useSoundTools'

/** One sound of the story, close up: its loudness as a curve, parts of it, and its effects. Everything can be taken back; the file is never changed. */
const editor = useSoundEditor()
const story = useStory()
const board = useSound()
const { playing, time, play, stop } = usePlayer()
const tools = useSoundTools(() => editor.id)
const { edit, sound, length, points, changed } = tools
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const view = useTemplateRef<HTMLElement>('view')
const PLAYED = 'editor'

const title = computed(() => {
  const id = editor.id
  if (id && (SCORES as readonly string[]).includes(id)) return `${SCORE_NAMES[id as Score]}: ${story.project[id as Score]?.name ?? ''}`
  const clip = board.clips.find((one) => one.id === id)
  const entry = story.project.entries.find((one) => one.id === id)
  return clip ? (clip.speaker ? `${clip.speaker}: ${clip.label}` : clip.label) : entry && 'label' in entry ? entry.label : ''
})
const effects = computed<Effects>(() => edit.value.effects ?? {})

const at = ref(0)
const part = ref<{ from: number; to: number }>()
const again = ref(false)
const comparing = ref(false)
const zoom = ref(1)
watch(() => editor.id, async (id) => {
  stop()
  ;[at.value, part.value, zoom.value] = [0, undefined, 1]
  await nextTick()
  if (id && !dialog.value?.open) dialog.value?.showModal()
  if (!id) dialog.value?.close()
})
// The sound may be gone, or shorter after a change.
watch(sound, (now) => now || editor.close())
watch(length, (now) => {
  at.value = Math.min(at.value, now)
  if (part.value && part.value.to > now) part.value = undefined
})

// Listening
let offset = 0
const slice = (whole: Samples, from: number, to = seconds(whole)) => whole.slice(Math.round(from * RATE), Math.round(to * RATE))
function listen(from = at.value) {
  if (!sound.value) return
  const [start, end] = part.value ? [from > part.value.from && from < part.value.to - 0.05 ? from : part.value.from, part.value.to] : [from >= length.value - 0.05 ? 0 : from, length.value]
  offset = start
  comparing.value = false
  const gain = 10 ** ((edit.value.gain ?? 0) / 20)
  const heard = slice(sound.value.sound, start, end)
  void play(PLAYED, gain === 1 ? heard : heard.map((x) => Math.max(-1, Math.min(1, x * gain))))
}
/** As it was before all changes, at the usual loudness, to compare. */
function compare() {
  if (!sound.value) return
  offset = 0
  comparing.value = true
  void play(PLAYED, level(sound.value.audio))
}
const isPlaying = computed(() => playing.value === PLAYED)
const toggle = () => (isPlaying.value ? (stop(), (again.value = false)) : listen())
const needle = computed(() => (isPlaying.value && !comparing.value ? Math.min(length.value, offset + time.value) : at.value))
watch(playing, (now, before) => {
  if (before !== PLAYED || now) return
  if (again.value && editor.id && !comparing.value) listen(part.value?.from ?? 0)
})
/** A change is heard at once, from the same place. */
watch(() => edit.value, () => {
  if (isPlaying.value && !comparing.value) listen(needle.value)
})

// The wave: a click moves the needle, dragging marks a part
let from = 0
const timeAt = (event: PointerEvent) => {
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return Math.max(0, Math.min(length.value, ((event.clientX - left) / width) * length.value))
}
function point(event: PointerEvent) {
  const now = timeAt(event)
  if (event.type === 'pointerdown') {
    if (event.button) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    from = now
    at.value = now
    part.value = undefined
    if (isPlaying.value) listen(now)
  } else if (event.buttons && (Math.abs(now - from) / length.value) * (event.currentTarget as HTMLElement).clientWidth > 4) part.value = { from: Math.min(from, now), to: Math.max(from, now) }
}
const x = (time: number) => `${(100 * time) / Math.max(0.001, length.value)}%`
const ticks = computed(() => marks(length.value, (((view.value?.clientWidth ?? 900) * zoom.value) || 900) / Math.max(0.1, length.value)))
function wheel(event: WheelEvent) {
  if (!event.ctrlKey) return
  event.preventDefault()
  const box = view.value!
  const pointer = event.clientX - box.getBoundingClientRect().left
  const share = (box.scrollLeft + pointer) / box.scrollWidth
  zoom.value = Math.max(1, Math.min(20, zoom.value * (event.deltaY < 0 ? 1.25 : 0.8)))
  void nextTick(() => (box.scrollLeft = share * box.scrollWidth - pointer))
}

const onPart = (act: (from: number, to: number) => unknown) => {
  if (part.value) act(part.value.from, part.value.to)
}
function takeOut() {
  onPart(tools.takeOut)
  at.value = part.value?.from ?? at.value
  part.value = undefined
}
function keepOnly() {
  onPart(tools.keepOnly)
  part.value = undefined
  at.value = 0
}
const CURVES: readonly [string, readonly (readonly [number, number])[]][] = [
  ['کم‌کم بلند', [[0, -24], [1, 0]]],
  ['کم‌کم آرام', [[0, 0], [1, -24]]],
  ['اوج در وسط', [[0, -12], [0.5, 3], [1, -12]]],
  ['دور و نزدیک', [[0, 0], [0.25, -14], [0.5, 0], [0.75, -14], [1, 0]]],
]

type Amount = 'pitch' | 'bass' | 'middle' | 'treble' | 'clean' | 'hiss' | 'clicks' | 'even' | 'echo' | 'room'
const AMOUNTS: Record<Amount, [name: string, least: number, most: number, step: number, hint: string]> = {
  pitch: ['زیر و بم', -12, 12, 0.5, 'صدا نازک‌تر یا کلفت‌تر می‌شود؛ طولش همان می‌ماند'],
  bass: ['صداهای بم', -12, 12, 1, 'گرمی و سنگینی صدا'],
  middle: ['صداهای میانی', -12, 12, 1, 'نزدیکی و وضوح کلمه‌ها'],
  treble: ['صداهای زیر', -12, 12, 1, 'روشنی صدا'],
  clean: ['حذف نویز', 0, 1, 0.05, 'نویز یکنواخت پشت صدا را کم می‌کند'],
  hiss: ['نرمی «س» و «ش»', 0, 1, 0.05, 'فقط وقتی تیز می‌شوند آرامشان می‌کند'],
  clicks: ['حذف تق و پف', 0, 1, 0.05, 'تق‌تق دهان و فوت روی میکروفون را برمی‌دارد'],
  even: ['یکنواختی بلندی', 0, 1, 0.05, 'جاهای آرام و بلند را به هم نزدیک می‌کند'],
  echo: ['پژواک', 0, 1, 0.05, 'تکرار صدا، مثل کوهستان'],
  room: ['فضا', 0, 1, 0.05, 'از اتاق کوچک تا غار'],
}
const CLEANERS: readonly Amount[] = ['clean', 'hiss', 'clicks', 'even']
const TONES: readonly Amount[] = ['pitch', 'bass', 'middle', 'treble', 'echo', 'room']
const amountsOf = (ids: readonly Amount[]) => ids.map((id) => [id, AMOUNTS[id]] as const)
const COLOURS: Record<Colour, string> = { phone: 'تلفن', radio: 'رادیو', wall: 'پشت دیوار', robot: 'ربات' }
const number = (event: Event) => Number((event.target as HTMLInputElement).value)
const shown = (value: number, most: number) => (most === 1 ? `${exact(Math.round(value * 100))}٪` : value ? `${value > 0 ? '+' : '−'}${exact(Math.abs(value))}` : '۰')
const same = (preset: Effects) => {
  const plain = ({ reversed: _, ...rest }: Effects) => JSON.stringify(Object.entries(rest).filter(([, value]) => value).sort())
  return plain(preset) === plain(effects.value)
}

function press(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (target.matches('input:not([type="range"])')) return
  const key = `${event.ctrlKey || event.metaKey ? 'Ctrl+' : ''}${event.code}`
  const own = target.matches('button, input, [role="slider"]')
  const step = event.shiftKey ? 1 : 0.1
  const KEYS: Record<string, () => unknown> = {
    Space: toggle,
    KeyR: () => (again.value = !again.value),
    KeyS: () => tools.silenceAt(at.value),
    KeyQ: () => tools.cutBefore(at.value),
    KeyW: () => tools.cutAfter(at.value),
    KeyX: takeOut,
    Delete: takeOut,
    'Ctrl+KeyA': () => (part.value = { from: 0, to: length.value }),
    'Ctrl+KeyZ': story.undo,
    'Ctrl+KeyY': story.redo,
    ...(!own && {
      ArrowLeft: () => (at.value = Math.max(0, at.value - step)),
      ArrowRight: () => (at.value = Math.min(length.value, at.value + step)),
      ArrowUp: () => onPart((a, b) => tools.raise(a, b, 1)),
      ArrowDown: () => onPart((a, b) => tools.raise(a, b, -1)),
      Home: () => (at.value = 0),
    }),
  }
  if (!KEYS[key] || (key === 'Space' && target.matches('button:focus-visible'))) return
  event.preventDefault()
  KEYS[key]()
}
</script>

<template>
  <dialog ref="dialog" class="booth" aria-labelledby="editor-title" @cancel.prevent="part ? (part = undefined) : editor.close()" @keydown="press">
    <template v-if="editor.id && sound">
      <header>
        <h2 id="editor-title"><AudioLines :size="22" aria-hidden="true" />{{ title }}</h2>
        <button type="button" class="icon" :disabled="!story.canUndo" aria-label="برگرداندن" title="برگرداندن (Ctrl + Z)" @click="story.undo()"><Undo2 :size="20" aria-hidden="true" /></button>
        <button type="button" class="icon" :disabled="!story.canRedo" aria-label="انجام دوباره" title="انجام دوباره (Ctrl + Y)" @click="story.redo()"><Redo2 :size="20" aria-hidden="true" /></button>
        <button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="editor.close()"><X :size="20" aria-hidden="true" /></button>
      </header>

      <div class="listen">
        <button type="button" class="go" :aria-label="isPlaying ? 'مکث' : 'پخش'" title="پخش و مکث (Space)" @click="toggle"><component :is="isPlaying ? Pause : Play" :size="22" fill="currentColor" aria-hidden="true" /></button>
        <p dir="ltr"><b>{{ timecode(needle) }}</b> <span class="quiet">{{ timecode(length) }}</span></p>
        <button type="button" :aria-pressed="again" title="پشت سر هم پخش شود (R)" @click="again = !again"><Repeat :size="18" aria-hidden="true" />تکرار</button>
        <button type="button" :aria-pressed="isPlaying && comparing" :disabled="!changed" title="همان صدا، پیش از همهٔ تغییرها" @click="isPlaying && comparing ? stop() : compare()"><Ear :size="18" aria-hidden="true" />صدای اصلی</button>
        <span class="space" />
        <label class="zoom">نزدیکی<input v-model.number="zoom" type="range" dir="ltr" min="1" max="20" step="0.1" title="Ctrl + چرخ ماوس" /></label>
      </div>

      <div ref="view" class="view" dir="ltr" @wheel="wheel">
        <div class="wave" :style="{ inlineSize: `${zoom * 100}%` }">
          <div class="ruler" aria-hidden="true"><span v-for="mark in ticks" :key="mark.at" :style="{ left: x(mark.at) }">{{ mark.label }}</span></div>
          <div class="stage" @pointerdown="point" @pointermove="point">
            <WaveShape :sound="sound.sound" :gain="10 ** ((edit.gain ?? 0) / 20)" />
            <i class="zero" />
            <div v-if="part" class="part" :style="{ left: x(part.from), width: x(part.to - part.from) }" />
            <LoudnessCurve :points="points" :gain="edit.gain ?? 0" :length="length" @add="tools.addPoint" @move="tools.movePoint" @remove="tools.removePoint" @gain="tools.gain" />
            <div class="needle" :style="{ left: x(needle) }" />
          </div>
        </div>
      </div>

      <div class="part-tools">
        <template v-if="part">
          <b>{{ exact(part.to - part.from) }} ثانیه:</b>
          <button type="button" title="این بازه بلندتر (↑)" @click="onPart((a, b) => tools.raise(a, b, 3))"><Plus :size="17" aria-hidden="true" />بلندتر</button>
          <button type="button" title="این بازه آرام‌تر (↓)" @click="onPart((a, b) => tools.raise(a, b, -3))"><Minus :size="17" aria-hidden="true" />آرام‌تر</button>
          <button type="button" title="جایش می‌ماند ولی شنیده نمی‌شود" @click="onPart(tools.hush)"><VolumeX :size="17" aria-hidden="true" />بی‌صدا</button>
          <button type="button" title="برداشته می‌شود و دو طرفش به هم می‌رسند (Delete)" @click="takeOut"><ScissorsLineDashed :size="17" aria-hidden="true" />حذف</button>
          <button type="button" title="در این بازه فقط نویز شنیده می‌شود؛ همان از همه‌جای صدا کم می‌شود. دست‌کم یک‌دهم ثانیه" :disabled="part.to - part.from < 0.1" @click="onPart(tools.learnNoise)"><AudioWaveform :size="17" aria-hidden="true" />این نویز است</button>
          <button type="button" title="بقیه بریده می‌شود" @click="keepOnly"><Scissors :size="17" aria-hidden="true" />فقط همین بماند</button>
        </template>
        <template v-else>
          <button type="button" :disabled="!tools.inside(at)" title="نیم ثانیه سکوت در جای نشانگر (S)" @click="tools.silenceAt(at)"><Timer :size="17" aria-hidden="true" />سکوت این‌جا</button>
          <button type="button" :disabled="!tools.inside(at)" title="پیش از نشانگر بریده شود (Q)" @click="tools.cutBefore(at)"><SquareSplitHorizontal :size="17" class="flip" aria-hidden="true" />قبلش را ببر</button>
          <button type="button" :disabled="!tools.inside(at)" title="بعد از نشانگر بریده شود (W)" @click="tools.cutAfter(at)"><SquareSplitHorizontal :size="17" aria-hidden="true" />بعدش را ببر</button>
          <button type="button" title="سکوت‌های بلندتر از سه‌دهم ثانیه کوتاه می‌شوند" @click="tools.tighten()"><ChevronsRightLeft :size="17" aria-hidden="true" />سکوت‌ها کوتاه</button>
          <span class="quiet">روی خط قرمز بزن تا نقطه بسازی و بکشش. روی موج بکش تا یک بازه انتخاب شود.</span>
        </template>
        <button v-if="edit.splices?.length" type="button" @click="tools.mend"><Eraser :size="17" aria-hidden="true" />برش‌های داخلی را بردار</button>
        <button v-if="edit.cut?.some(Boolean)" type="button" @click="tools.uncut"><Eraser :size="17" aria-hidden="true" />سر و ته را برگردان</button>
      </div>

      <div class="settings">
        <section>
          <h3>بلندی</h3>
          <div class="chips"><button v-for="[name, shape] in CURVES" :key="name" type="button" @click="tools.curve(shape)">{{ name }}</button><button v-if="points.length" type="button" @click="tools.curve([])"><Eraser :size="16" aria-hidden="true" />بی‌منحنی</button></div>
          <label>همه‌اش<input type="range" dir="ltr" :min="GAIN.least" :max="GAIN.most" step="0.5" :value="edit.gain ?? 0" @dblclick="tools.gain(0)" @change="tools.gain(number($event))" /><output>{{ shown(edit.gain ?? 0, 12) }}</output></label>
          <div class="fades"><span>آرام بیاید <SecondsField :model-value="edit.fade?.[0] ?? 0" label="آرام آمدن" :most="length" @update:model-value="tools.fade($event, edit.fade?.[1] ?? 0)" /></span><span>آرام برود <SecondsField :model-value="edit.fade?.[1] ?? 0" label="آرام رفتن" :most="length" @update:model-value="tools.fade(edit.fade?.[0] ?? 0, $event)" /></span></div>
          <label title="زیر و بم صدا عوض نمی‌شود">تندی<input type="range" dir="ltr" :min="SPEEDS.least" :max="SPEEDS.most" step="0.05" :value="edit.speed ?? 1" @dblclick="tools.speed(1)" @change="tools.speed(number($event))" /><output>{{ exact(edit.speed ?? 1) }}×</output></label>
        </section>
        <section>
          <h3>تمیزکاری</h3>
          <label v-for="[id, [name, least, most, step, hint]] in amountsOf(CLEANERS)" :key="id" :title="`${hint}. دوبار کلیک: صفر`">{{ name }}<input type="range" dir="ltr" :min="least" :max="most" :step="step" :value="effects[id] ?? 0" @dblclick="tools.effect({ [id]: undefined })" @change="tools.effect({ [id]: number($event) || undefined })" /><output>{{ shown(effects[id] ?? 0, most) }}</output></label>
        </section>
        <section>
          <h3>رنگ صدا</h3>
          <label v-for="[id, [name, least, most, step, hint]] in amountsOf(TONES)" :key="id" :title="`${hint}. دوبار کلیک: صفر`">{{ name }}<input type="range" dir="ltr" :min="least" :max="most" :step="step" :value="effects[id] ?? 0" @dblclick="tools.effect({ [id]: undefined })" @change="tools.effect({ [id]: number($event) || undefined })" /><output>{{ shown(effects[id] ?? 0, most) }}</output></label>
        </section>
        <section>
          <h3>افکت آماده</h3>
          <div class="chips"><button v-for="{ name, effects: preset } in PRESETS" :key="name" type="button" :aria-pressed="same(preset)" @click="tools.effects(same(preset) ? undefined : preset)">{{ name }}</button></div>
          <h3>از کجا شنیده شود؟</h3>
          <div class="chips"><button v-for="(name, colour) in COLOURS" :key="colour" type="button" :aria-pressed="effects.colour === colour" @click="tools.effect({ colour: effects.colour === colour ? undefined : colour })">{{ name }}</button></div>
          <div class="chips"><button type="button" :aria-pressed="Boolean(effects.reversed)" @click="tools.reverse()"><Rewind :size="16" aria-hidden="true" />برعکس</button><button v-if="changed" type="button" @click="tools.reset"><RotateCcw :size="16" aria-hidden="true" />همه‌چیز مثل اول</button></div>
        </section>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(80rem, calc(100vw - 1rem)); max-inline-size: none; max-block-size: calc(100dvh - 1rem); padding: 0.75rem 1.25rem 1.25rem; overflow: auto; border: 0; border-radius: 1rem; }
dialog[open] { display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; gap: 0.75rem; align-content: start; }
dialog::backdrop { background: var(--veil); }
header, .listen, .part-tools, .chips, .fades { display: flex; align-items: center; gap: 0.5rem; }
h2 { display: flex; flex: 1; align-items: center; gap: 0.5rem; min-inline-size: 0; overflow: hidden; font-size: 1.1rem; text-overflow: ellipsis; white-space: nowrap; }
.listen { flex-wrap: wrap; }
.listen b { font-size: 1.25rem; font-variant-numeric: tabular-nums; }
.go, .go:hover:not(:disabled) { inline-size: 2.9rem; min-block-size: 2.9rem; padding: 0; border: 0; border-radius: 50%; background: var(--saffron); color: var(--ink); }
.space { flex: 1; }
.zoom { display: flex; align-items: center; gap: 0.5rem; }
.view { overflow: auto hidden; border-radius: 0.5rem; background: var(--lane); scrollbar-width: thin; scrollbar-color: var(--quiet) transparent; }
.ruler { position: relative; block-size: 1.5rem; background: var(--ground); }
.ruler span { position: absolute; inset-block: 0; padding-inline-start: 0.35rem; border-inline-start: 1px solid var(--quiet); color: var(--quiet); font-size: 0.75rem; line-height: 1.5rem; pointer-events: none; }
.stage { --curve: light-dark(#a81c58, #ff7d9c); position: relative; block-size: clamp(9rem, 28dvh, 16rem); color: light-dark(#7b5a86, #ffc940); cursor: text; touch-action: pan-x; user-select: none; }
.zero { position: absolute; inset-inline: 0; inset-block-start: 25%; border-block-start: 1px dashed color-mix(in srgb, var(--text) 30%, transparent); pointer-events: none; }
.part { position: absolute; inset-block: 0; border-inline: 2px solid var(--turquoise); background: color-mix(in srgb, var(--turquoise) 28%, transparent); pointer-events: none; }
.needle { position: absolute; inset-block: 0; inline-size: 2px; margin-inline-start: -1px; background: var(--pumpkin); pointer-events: none; }
.part-tools { flex-wrap: wrap; min-block-size: 2.5rem; font-size: 0.875rem; }
.part-tools button { min-block-size: 2.2rem; }
.flip { scale: -1 1; }
.settings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr)); gap: 1rem 2rem; }
section { display: grid; gap: 0.5rem; align-content: start; }
h3 { font-size: 1rem; }
.chips { flex-wrap: wrap; }
.chips button { min-block-size: 2.2rem; padding-inline: 0.75rem; font-size: 0.875rem; }
.fades { flex-wrap: wrap; gap: 0.25rem 1rem; }
section label { display: grid; grid-template-columns: 7rem minmax(0, 1fr) 3rem; align-items: center; gap: 0.6rem; min-block-size: 1.9rem; }
output { font-variant-numeric: tabular-nums; font-weight: 700; }
[aria-pressed='true'], [aria-pressed='true']:hover:not(:disabled) { background: var(--saffron); color: var(--ink); }
@media (pointer: coarse) { .part-tools button, .chips button { min-block-size: 2.75rem; } }
</style>
