<script setup lang="ts">
import { Bookmark, Music as MusicIcon, TriangleAlert, VolumeX } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { RATE, seconds } from '@/domain/audio/signal'
import { isSound } from '@/domain/production/take'
import { BACKGROUND, SCENE, trackOf, type Clip, placeOf, SCORE, SCORES } from '@/domain/production/timeline'
import { inkOf } from '../colours'
import { SCORE_NAMES, useMenus } from '../desk/useMenus'
import LoudnessCurve from '../editor/LoudnessCurve.vue'
import { openMenu } from '../menu/menu'
import PumpkinMark from '../scene/PumpkinMark.vue'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import { stored } from '../stored'
import ClipTools from './ClipTools.vue'
import OverviewStrip from './OverviewStrip.vue'
import { edgeScroll } from './edgeScroll'
import { marks } from './ruler'
import TrackHead from './TrackHead.vue'
import TransportBar from './TransportBar.vue'
import { useClipDrag } from './useClipDrag'
import { useClipTools } from './useClipTools'
import WaveShape from './WaveShape.vue'

/** The story as tracks in time, from its first word on: what has no sound yet is pale. Time runs from left to right, as in every audio program. */
defineProps<{ open: boolean }>()
const emit = defineEmits<{ fold: [] }>()
const CLOSEST = 240 // pixels a second
const USUAL = 28
const look = stored('ghessesaz-timeline-look', { snaps: true, tall: false })

const story = useStory()
const desk = useDesk()
const sound = useSound()
const studio = useStudio()
const production = useProduction()
const menus = useMenus()
const tools = useClipTools()

const scores = computed(() => SCORES.flatMap((score) => {
  const music = story.project[score]
  return music ? [{ score, music, place: placeOf(sound.backing, score, sound.length * RATE) }] : []
}))
const doubtful = computed(() => new Set([...story.chosen].flatMap(([id, take]) => (isSound(take) ? [] : [id]))))
/** The track stays when it is muted. */
const hasBeds = computed(() => story.project.entries.some((entry) => entry.kind === 'ambience' && story.project.cueSounds[entry.id]))
const lanes = computed(() =>
  [...story.characters, SCENE]
    .map((name) => ({ name, label: name === SCENE ? 'صداهای صحنه' : name, ink: name === SCENE ? 'var(--lake)' : inkOf(name, story.characters), clips: sound.clips.flatMap((clip, i) => (trackOf(clip) === name ? [{ clip, i }] : [])) }))
    .filter(({ clips }) => clips.length),
)

// Zoom
const view = useTemplateRef<HTMLElement>('view')
const heads = useTemplateRef<HTMLElement>('heads')
const pixels = ref(USUAL)
const room = () => (view.value?.clientWidth || 800) - (heads.value?.offsetWidth ?? 0)
const wholeStory = () => (room() - 24) / Math.max(1, sound.length)
const fit = () => (pixels.value = Math.min(CLOSEST, wholeStory()))
/** What is under the pointer stays there; without one, the needle, or the middle when the needle is out of sight. */
async function zoom(by: number, around?: number) {
  const box = view.value!
  const seen = sound.at >= frame.value.from && sound.at <= frame.value.to
  const fixed = around ?? (seen ? sound.at : (frame.value.from + frame.value.to) / 2)
  const before = fixed * pixels.value - box.scrollLeft
  pixels.value = Math.max(farthest(), Math.min(CLOSEST, pixels.value * by))
  await nextTick()
  box.scrollLeft = fixed * pixels.value - before
}
const farthest = () => Math.min(wholeStory(), CLOSEST)
/** The slider goes by equal factors, as the eye does. */
const near = computed(() => Math.max(0, Math.log(pixels.value / farthest()) / Math.max(1e-6, Math.log(CLOSEST / farthest()))))
const goNear = (share: number) => zoom((farthest() * (CLOSEST / farthest()) ** share) / pixels.value)
/** The part of the story that is in sight. */
const scrolled = ref(0)
const width = ref(800)
const frame = computed(() => ({ from: scrolled.value / pixels.value, to: Math.min(sound.length, (scrolled.value + width.value) / pixels.value) }))
const follow = () => ((scrolled.value = view.value?.scrollLeft ?? 0), (width.value = room()))
const watcher = new ResizeObserver(follow)
onMounted(() => watcher.observe(view.value!))
onBeforeUnmount(() => {
  watcher.disconnect()
  letGo()
})
/** What is dragged to an end of the view takes the view along. */
const edge = edgeScroll(() => view.value!, () => {
  const { left } = view.value!.getBoundingClientRect()
  return [left + (heads.value?.offsetWidth ?? 0), left + view.value!.clientWidth]
})
const goTo = (time: number) => (view.value!.scrollLeft = time * pixels.value)
function wheel(event: WheelEvent) {
  if (!event.ctrlKey) return
  event.preventDefault()
  void zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, timeAt(event))
}
onMounted(() => (pixels.value = Math.max(Math.min(CLOSEST, wholeStory()), USUAL)))
const ticks = computed(() => marks(sound.length, pixels.value))
const x = (time: number) => `${time * pixels.value}px`
watch(() => sound.at, (now) => {
  const box = view.value
  if (!box || scrubbing) return
  const head = now * pixels.value - box.scrollLeft
  if (head > room() * (sound.isPlaying ? 0.92 : 1) || head < 0) box.scrollLeft = now * pixels.value - room() * 0.1
})
/** The line chosen in the script is brought into sight here too. */
watch(() => desk.clipId, async (id) => {
  await nextTick()
  if (id && !drag.value) document.getElementById(`clip-${id}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
})

const { drag, grab, move, drop, cancel, by, shift, growth } = useClipDrag({ pixels: () => pixels.value, snaps: () => look.value.snaps, scrolled: () => view.value?.scrollLeft ?? 0, edge })
const fadeOf = ({ id }: Clip, i: number) => [(story.project.edits[id]?.fade?.[0] ?? 0) + by(i, 'comes'), (story.project.edits[id]?.fade?.[1] ?? 0) + by(i, 'goes')] as const

const timeAt = (event: MouseEvent) => (event.clientX - view.value!.getBoundingClientRect().left + view.value!.scrollLeft - (heads.value?.offsetWidth ?? 0)) / pixels.value
/** Where a marked stretch began, while it is being drawn with Shift. */
let marking: number | undefined
let scrubbing: AbortController | undefined
/** The needle follows the pointer until it is let go, wherever on the screen that is. */
function scrub(event: PointerEvent) {
  if (event.button) return
  letGo()
  scrubbing = new AbortController()
  const { signal } = scrubbing
  window.addEventListener('pointermove', (moved) => {
    if (!moved.buttons) return letGo()
    edge.hold(moved.clientX, () => pointTo(timeAt(moved)))
    pointTo(timeAt(moved))
  }, { signal })
  window.addEventListener('pointerup', letGo, { signal })
  window.addEventListener('pointercancel', letGo, { signal })
  marking = event.shiftKey ? within(timeAt(event)) : undefined
  if (marking === undefined) pointTo(timeAt(event))
  else sound.loop = undefined
}
function letGo() {
  scrubbing?.abort()
  scrubbing = undefined
  edge.release()
}
const within = (time: number) => Math.max(0, Math.min(sound.length, time))
function pointTo(at: number) {
  const time = within(at)
  if (marking === undefined) return sound.goTo(time)
  if (Math.abs(time - marking) * pixels.value > 3) sound.loop = { from: Math.min(time, marking), to: Math.max(time, marking) }
}

// Menus
function clipMenu(event: MouseEvent, clip: Clip) {
  desk.chooseClip(clip.id)
  openMenu(event, clip.speaker ? `${clip.speaker}: ${clip.label}` : clip.label, menus.clipMenu(clip, event.clientX ? timeAt(event) : sound.at))
}
const placeMenu = (event: MouseEvent) => openMenu(event, 'تایم‌لاین', menus.placeMenu(Math.max(0, timeAt(event)), { fit }))

</script>

<template>
  <section class="timeline booth" :class="{ tall: look.tall }" aria-label="تایم‌لاین">
    <TransportBar :open="open" :near="near" :snaps="look.snaps" :tall="look.tall" @zoom="zoom" @near="goNear" @fit="fit" @fold="emit('fold')" @snap="look.snaps = !look.snaps" @height="look.tall = !look.tall" />
    <template v-if="open"><ClipTools /><OverviewStrip :from="frame.from" :to="frame.to" @look="goTo" /></template>
    <div v-show="open" ref="view" class="view" @scroll.passive="follow" dir="ltr" role="group" aria-label="ترک‌های قصه" @wheel="wheel">
      <div class="sheet" :style="{ '--length': x(sound.length), '--grid': x(ticks[1]?.at ?? 1) }">
        <div ref="heads" class="corner" />
        <div class="ruler" @pointerdown="scrub" @contextmenu="placeMenu">
          <em v-if="sound.loop" :style="{ left: x(sound.loop.from), width: x(sound.loop.to - sound.loop.from) }" />
          <span v-for="mark in ticks" :key="mark.at" :style="{ left: x(mark.at) }">{{ mark.label }}</span>
          <button v-for="{ title, from } in sound.chapters" :key="from" type="button" class="chapter" :title="`فصل: ${title}`" :style="{ left: x(from) }" @pointerdown.stop @click="sound.goTo(from)"><Bookmark :size="13" aria-hidden="true" /><span dir="rtl">{{ title }}</span></button>
        </div>

        <template v-for="lane in lanes" :key="lane.name">
          <TrackHead class="cell" :name="lane.label" :ink="lane.ink" :track="story.project.tracks[lane.name] ?? {}" @change="studio.setTrack(lane.name, $event)" @menu="openMenu($event, lane.label, menus.trackMenu(lane.name))" />
          <div class="lane" :style="{ '--voice': lane.ink }" @pointerdown.self="scrub" @contextmenu="placeMenu">
            <button v-for="{ clip, i } in lane.clips" :id="`clip-${clip.id}`" :key="clip.id" type="button" class="clip" :class="{ planned: clip.planned, muted: clip.muted && !clip.planned, held: drag?.moved && drag.clip === i, busy: production.working === clip.id }"
              :tabindex="clip.id === desk.clipId ? 0 : -1" :aria-pressed="clip.id === desk.clipId" :aria-label="`${lane.label}: ${clip.label}${clip.planned ? '، هنوز ساخته نشده' : ''}`" :title="clip.label" :style="{ left: x(sound.startOf(clip) + shift(i)), width: x(seconds(clip.sound) + growth(i)) }"
              @click="desk.chooseClip(clip.id)" @dblclick="sound.playFrom(sound.startOf(clip))" @contextmenu="clipMenu($event, clip)" @pointerdown="grab($event, i)" @pointermove="move" @pointerup="drop" @pointercancel="cancel">
              <span class="label" dir="rtl"><TriangleAlert v-if="doubtful.has(clip.id)" :size="14" aria-label="شاید درست نگفته باشد" /><VolumeX v-if="story.project.edits[clip.id]?.muted" :size="14" aria-label="بی‌صدا" />{{ clip.label }}</span>
              <WaveShape v-if="!clip.planned" :sound="clip.sound" :gain="clip.gain" />
              <template v-for="[comes, goes] in [fadeOf(clip, i)]" :key="clip.id"><s v-if="comes" class="comes" :style="{ width: x(comes) }" /><s v-if="goes" class="goes" :style="{ width: x(goes) }" /></template>
              <template v-if="!clip.planned && clip.id === desk.clipId">
                <i v-for="edge in (['start', 'end'] as const)" :key="edge" :class="edge" :title="edge === 'start' ? 'بکش تا اولش بریده شود' : 'بکش تا آخرش بریده شود'" @pointerdown.stop="grab($event, i, edge)" @pointermove.stop="move" @pointerup.stop="drop" />
                <u v-for="part in (['comes', 'goes'] as const)" :key="part" :class="part" :style="{ [part === 'comes' ? 'left' : 'right']: `max(9px, ${x(fadeOf(clip, i)[part === 'comes' ? 0 : 1])} - 6px)` }" :title="part === 'comes' ? 'بکش تا آرام بیاید' : 'بکش تا آرام برود'" @pointerdown.stop="grab($event, i, part)" @pointermove.stop="move" @pointerup.stop="drop" />
                <LoudnessCurve class="over" :points="tools.points.value" :gain="tools.edit.value.gain ?? 0" :length="tools.length.value" @add="tools.addPoint" @move="tools.movePoint" @remove="tools.removePoint" @gain="tools.gain" />
              </template>
            </button>
          </div>
        </template>

        <template v-if="hasBeds">
          <TrackHead class="cell" name="صدای زمینه" :track="story.project.tracks[BACKGROUND] ?? {}" @change="studio.setTrack(BACKGROUND, $event)" @menu="openMenu($event, 'صدای زمینه', menus.trackMenu(BACKGROUND))" />
          <div class="lane" @contextmenu="placeMenu"><button v-for="part in sound.backing.beds" :key="part.id" :id="`clip-${part.id}`" type="button" class="clip music" :style="{ left: x(part.start / RATE + sound.lead), width: x((part.end - part.start) / RATE) }" @click="desk.choose(part.id, true)"><span class="label" dir="rtl">{{ part.label }}</span><WaveShape :sound="part.sound" full /></button></div>
        </template>

        <TrackHead v-if="scores.length" class="cell" name="آهنگ" :track="story.project.tracks[SCORE] ?? {}" @change="studio.setTrack(SCORE, $event)" @menu="openMenu($event, 'آهنگ', [{ items: menus.scoreItems() }])" />
        <div v-if="scores.length" class="lane" @contextmenu="placeMenu">
          <button v-for="{ score, music, place: [start, end] } in scores" :key="score" :id="`clip-${score}`" type="button" class="clip music" :class="{ under: score === 'music' }" :style="{ left: x(start), width: x(end - start) }" :aria-label="`${SCORE_NAMES[score]}: ${music.name}`" @contextmenu="openMenu($event, SCORE_NAMES[score], menus.musicMenu(score, music))" @click="openMenu($event, SCORE_NAMES[score], menus.musicMenu(score, music))"><span class="label" dir="rtl">{{ SCORE_NAMES[score] }}: {{ music.name }}</span><WaveShape :sound="music.sound" full /></button>
        </div>
        <template v-if="scores.length < SCORES.length">
          <div class="cell" />
          <div class="lane slim" @contextmenu="placeMenu"><span dir="rtl" class="add"><button v-for="score in SCORES.filter((one) => !story.project[one])" :key="score" type="button" class="bare" @click="menus.musicFromLibrary(score)"><MusicIcon :size="18" aria-hidden="true" />{{ SCORE_NAMES[score] }}</button></span></div>
        </template>

        <div v-if="sound.loop" class="band" :style="{ left: `calc(var(--heads) + ${x(sound.loop.from)})`, width: x(sound.loop.to - sound.loop.from) }" aria-hidden="true" />
        <div class="needle" :style="{ transform: `translateX(${x(sound.at)})` }" aria-hidden="true"><PumpkinMark :singing="sound.isPlaying" /></div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.timeline { --lane: 3.6rem; --heads: 11.5rem; display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); align-content: start; min-inline-size: 0; min-block-size: 0; }
.tall { --lane: 6.5rem; }
.view { grid-row: 4; margin-block-start: 0.35rem; overflow: auto; overscroll-behavior: contain; scrollbar-color: var(--quiet) transparent; scrollbar-width: thin; }
.sheet { position: relative; overflow: clip; display: grid; grid-template-columns: var(--heads) calc(var(--length) + 1.5rem); inline-size: max-content; min-inline-size: 100%; }
.corner, .cell { position: sticky; left: 0; z-index: 3; background: var(--surface); border-block-start: 1px solid var(--line); border-inline-end: 1px solid var(--line); }
.corner { inset-block-start: 0; z-index: 5; background: var(--ground); }
.ruler { position: sticky; inset-block-start: 0; z-index: 2; block-size: 1.7rem; background: var(--ground); border-block-start: 1px solid var(--line); cursor: ew-resize; touch-action: none; }
.ruler span { position: absolute; inset-block: 0; padding-inline-start: 0.35rem; border-inline-start: 1px solid var(--quiet); font-size: 0.75rem; line-height: 1.7rem; color: var(--quiet); font-variant-numeric: tabular-nums; user-select: none; pointer-events: none; }
.ruler .chapter { position: absolute; inset-block: 1px; display: flex; align-items: center; gap: 0.2rem; min-block-size: 0; max-inline-size: 10rem; padding: 0 0.4rem; border: 0; border-radius: 0 0.4rem 0.4rem 0; background: var(--saffron); color: var(--ink); font-size: 0.75rem; }
.ruler .chapter span { position: static; overflow: hidden; padding: 0; border: 0; color: inherit; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.ruler em { position: absolute; inset-block: 0; border-inline: 2px solid var(--accent); background: color-mix(in srgb, var(--saffron) 45%, transparent); pointer-events: none; }
.band { position: absolute; inset-block: 1.7rem 0; z-index: 1; border-inline: 1px solid var(--accent); background: color-mix(in srgb, var(--saffron) 12%, transparent); pointer-events: none; }
.lane { position: relative; min-block-size: var(--lane); background: repeating-linear-gradient(to right, color-mix(in srgb, var(--text) 9%, transparent) 0 1px, transparent 1px var(--grid)) var(--lane); border-block-start: 1px solid var(--line); }
.lane.slim { display: flex; align-items: center; min-block-size: 2.6rem; background: none; }
.lane.slim button { min-block-size: 2.1rem; }

.clip { position: absolute; inset-block: 0.2rem; display: grid; grid-template-rows: 1.25rem minmax(0, 1fr); align-items: stretch; justify-content: stretch; justify-items: stretch; gap: 0; min-block-size: 0; min-inline-size: 3px; padding: 0; overflow: hidden; border: 1px solid color-mix(in srgb, var(--voice) 45%, transparent); border-radius: 0.35rem; background: light-dark(color-mix(in srgb, var(--voice) 14%, #fff), color-mix(in srgb, var(--voice) 34%, #1e1722)); color: light-dark(var(--voice), color-mix(in oklab, var(--voice) 45%, #fff)); cursor: grab; }
.clip:hover:not(:disabled) { border-color: var(--voice); }
.clip:active:not(:disabled) { translate: none; }
.clip[aria-pressed='true'], .clip[aria-pressed='true']:hover { background: var(--saffron); color: var(--ink); box-shadow: 0 0 0 2px var(--text); z-index: 1; }
.clip:focus-visible { outline: 3px solid var(--accent); }
.planned, .planned:hover:not(:disabled) { border: 1.5px dashed var(--quiet); background: color-mix(in srgb, var(--text) 6%, transparent); color: var(--text); }
.planned .label { background: none; font-weight: 400; }
.planned[aria-pressed='true'], .planned[aria-pressed='true']:hover { background: color-mix(in srgb, var(--saffron) 35%, transparent); color: var(--text); }
.held { cursor: grabbing; opacity: 0.9; }
.label { display: block; padding-inline: 0.4rem; overflow: hidden; background: color-mix(in srgb, var(--voice) 14%, transparent); font-size: 0.75rem; font-weight: 700; line-height: 1.25rem; text-align: start; text-overflow: ellipsis; white-space: nowrap; }
.label svg { display: inline; margin-inline-end: 0.2rem; vertical-align: -0.15rem; color: var(--accent); }
.muted > :not(.label) { opacity: 0.35; }
.muted .label { text-decoration: line-through; }
.busy { animation: work 0.8s ease-in-out infinite alternate; }
/* The words stay readable: only the edge moves. */
@keyframes work { to { box-shadow: inset 0 0 0 3px var(--saffron); } }
.start, .end { position: absolute; inset-block: 0; inline-size: 9px; background: var(--ink); opacity: 0.55; cursor: ew-resize; }
.start:hover, .end:hover { opacity: 1; }
.start { left: 0; }
.end { right: 0; }
s { position: absolute; inset-block: 1.25rem 0; background: rgb(0 0 0 / 0.28); pointer-events: none; }
s.comes { left: 0; clip-path: polygon(0 0, 100% 0, 0 100%); }
s.goes { right: 0; clip-path: polygon(0 0, 100% 0, 100% 100%); }
u { position: absolute; text-decoration: none; touch-action: none; }
u.comes, u.goes { inset-block-start: 1.3rem; inline-size: 12px; block-size: 12px; border: 2px solid #fff; border-radius: 50%; background: var(--ink); cursor: ew-resize; }
.over { inset-block-start: 1.25rem; inset-inline: 0; }
.music { --voice: var(--lake); background: var(--turquoise); color: var(--lake); cursor: pointer; }
.music:hover:not(:disabled) { background: color-mix(in srgb, var(--turquoise) 85%, #fff); }
.music .label { color: var(--ink); }
.under { opacity: 0.75; block-size: 45%; inset-block-end: 2px; inset-block-start: auto; }
.add { position: sticky; left: calc(var(--heads) + 0.5rem); display: inline-flex; }

.needle { position: absolute; inset-block: 0; left: var(--heads); z-index: 2; inline-size: 2px; margin-inline-start: -1px; background: var(--pumpkin); pointer-events: none; }
.needle svg { position: sticky; inset-block-start: 0.1rem; inline-size: 1.4rem; margin-inline-start: calc(1px - 0.7rem); }
@media (pointer: coarse) { .timeline:not(.tall) { --lane: 4.5rem; } }
@media (max-width: 47.99rem) { .timeline { --heads: 5.8rem; --lane: 4.5rem; } }
@media (prefers-reduced-motion: reduce) { .busy { animation: none; box-shadow: inset 0 0 0 3px var(--saffron); } }
</style>
