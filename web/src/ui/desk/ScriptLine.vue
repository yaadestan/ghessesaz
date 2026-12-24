<script setup lang="ts">
import { AudioLines, Check, ChevronDown, Clock, EllipsisVertical, GripVertical, Hammer, LoaderCircle, MessagesSquare, Minus, Plus, Timer, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, useTemplateRef } from 'vue'
import { level } from '@/domain/production/timeline'
import { isSound } from '@/domain/production/take'
import { MOODS } from '@/domain/story/mood'
import { isSpeech, type Entry, type Pause, type Speech } from '@/domain/story/story'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import SecondsField from '../components/SecondsField.vue'
import { fa } from '../digits'
import EditableText from '../menu/EditableText.vue'
import { openMenu, spotOf } from '../menu/menu'
import { MOOD_ICONS } from '../moodIcons'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { editLine } from './editLine'
import { useMenus } from './useMenus'

/** One line of the script: who says it and how, its words, and its sound. */
const props = defineProps<{ entry: Entry; known: ReadonlySet<string> }>()
const story = useStory()
const desk = useDesk()
const production = useProduction()
const sound = useSound()
const menus = useMenus()
const words = useTemplateRef<InstanceType<typeof EditableText>>('words')

const chosen = computed(() => desk.line?.id === props.entry.id)
const segment = computed(() => desk.segmentOf.get(props.entry.id))
/** The sound stands at the first line of its segment. */
const leads = computed(() => segment.value?.lineIds[0] === props.entry.id)
const overlap = computed(() => (leads.value ? sound.clips.find(({ id }) => id === segment.value!.id)?.overlap : undefined))
const take = computed(() => segment.value && story.chosen.get(segment.value.id))
const working = computed(() => Boolean(segment.value) && production.working === segment.value!.id)
const waiting = computed(() => Boolean(segment.value) && production.waiting.has(segment.value!.id))
const voiceless = computed(() => !production.paid && isSpeech(props.entry) && story.silentCharacters.includes(props.entry.speaker))

/** Enter ends the line, as in every text editor: what stands after the cursor becomes the next line. */
async function enter(at: number) {
  await nextTick()
  const { text } = props.entry as Speech
  await editLine(text.slice(at).trim() && text.slice(0, at).trim() ? story.split(props.entry.id, at) : story.insert(props.entry.id, 'speech'))
}
const pick = (part: { from: number; to: number; text: string }, pointed = false) => (desk.picked = { line: props.entry.id, ...part, pointed })
const SHORT = 0.05 // seconds; a shorter silence is none
const wait = (seconds: number) => story.editEntry<Pause>(props.entry.id, { seconds: Math.max(SHORT, Math.round(seconds * 100) / 100) })

/** The right click on words that are not selected is about the word under it. */
function selectWordAt({ clientX, clientY }: MouseEvent) {
  const selection = getSelection()
  if (!selection || !clientX || (selection.toString().trim() && desk.picked?.line === props.entry.id)) return
  const spot = document.caretPositionFromPoint?.(clientX, clientY)
  const place = spot ? { node: spot.offsetNode, offset: spot.offset } : (({ startContainer: node, startOffset: offset }) => ({ node, offset }))(document.caretRangeFromPoint(clientX, clientY) ?? new Range())
  if (!(place.node instanceof Text)) return
  const { data } = place.node
  const word = [...data.matchAll(/[\p{L}\p{M}\u200c]+/gu)].find(({ index, 0: found }) => index <= place.offset && place.offset <= index + found.length)
  if (word) selection.setBaseAndExtent(place.node, word.index, place.node, word.index + word[0].length)
}
async function openLineMenu(event: MouseEvent) {
  const inWords = (event.target as HTMLElement).closest('[role="textbox"]')
  const spot = spotOf(event)
  desk.choose(props.entry.id)
  words.value?.commit()
  await nextTick()
  if (inWords) selectWordAt(event)
  const part = inWords && words.value?.selected()
  if (part) pick(part)
  openMenu(spot, menus.nameOf(props.entry), menus.lineMenu(props.entry, part ? { line: props.entry.id, ...part } : undefined))
}
</script>

<template>
  <li :id="`line-${entry.id}`" :class="[entry.kind, { chosen, guess: isSpeech(entry) && !entry.certain }]" :style="isSpeech(entry) ? { '--voice': inkOf(entry.speaker, story.characters) } : undefined"
    :aria-current="chosen || undefined" @pointerdown="desk.choose(entry.id)" @contextmenu="openLineMenu">
    <span class="grip" draggable="true" title="بکش و جابه‌جا کن" aria-hidden="true"><GripVertical :size="16" /></span>
    <template v-if="isSpeech(entry)">
      <div class="sound">
        <template v-if="leads && segment">
          <span v-if="working" class="working" role="status" aria-label="در حال ساختن"><LoaderCircle :size="22" aria-hidden="true" /></span>
          <span v-else-if="waiting" class="queued" title="در نوبت ساختن"><Clock :size="18" aria-label="در نوبت ساختن" /></span>
          <PlayButton v-else-if="take" :id="`${segment.id}#${take.seed}`" :sound="() => story.heard(segment!.id, take!)" :label="`شنیدن حرف ${entry.speaker}`" />
          <button v-else type="button" class="make" :disabled="voiceless" :aria-label="`ساختن صدای این جملهٔ ${entry.speaker}`" :title="voiceless ? `${entry.speaker} هنوز صدا ندارد` : 'صدای همین جمله را بساز'" @click="production.makeOne(segment)"><Hammer :size="18" aria-hidden="true" /></button>
        </template>
        <span v-else class="joined" title="با جملهٔ بالا در یک نفس خوانده می‌شود" />
      </div>
      <div class="words">
        <p class="who">
          <button type="button" class="name voice" aria-haspopup="menu" title="چه کسی می‌گوید؟" @click="openMenu($event, 'چه کسی می‌گوید؟', menus.speakerMenu(entry))">{{ entry.speaker }}<ChevronDown :size="14" aria-hidden="true" /></button>
          <button type="button" class="mood" aria-haspopup="menu" title="با چه لحنی؟" @click="openMenu($event, 'با چه لحنی؟', menus.moodMenu(entry))"><component :is="MOOD_ICONS[entry.mood]" :size="16" aria-hidden="true" />{{ MOODS[entry.mood] }}<ChevronDown :size="14" aria-hidden="true" /></button>
          <span v-if="overlap" class="over" title="کلیک راست ← «کی شروع شود؟»"><MessagesSquare :size="16" aria-hidden="true" />{{ overlap === 'together' ? 'هم‌زمان با قبلی' : 'می‌پرد وسط حرف قبلی' }}</span>
          <span v-if="leads && take && !isSound(take)" class="warn doubt" :title="take.heard ? `شنیدم: «${take.heard}»` : undefined"><TriangleAlert :size="16" aria-hidden="true" />گوش بده؛ شاید درست نگفته باشد</span>
        </p>
        <EditableText ref="words" class="text" :text="entry.text" :label="`حرف ${entry.speaker}`" placeholder="چه می‌گوید؟" :known="known" @focusin="desk.choose(entry.id)" @commit="story.editEntry<Speech>(entry.id, { text: $event })" @pick="pick" @enter="enter" />
        <div v-if="!entry.certain" class="actions">
          <span>گوینده <b>{{ entry.speaker }}</b> است؟</span>
          <button type="button" @click="story.editEntry<Speech>(entry.id, { certain: true })"><Check :size="18" aria-hidden="true" />بله</button>
          <button type="button" class="bare" @click="openMenu($event, 'چه کسی می‌گوید؟', menus.speakerMenu(entry))">نه، کس دیگری</button>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="sound"><PlayButton v-if="story.project.cueSounds[entry.id]" :id="entry.id" :sound="level(story.project.cueSounds[entry.id]!)" label="شنیدن این صدا" /><component :is="entry.kind === 'pause' ? Timer : AudioLines" v-else :size="20" class="quiet" aria-hidden="true" /></div>
      <p v-if="entry.kind === 'pause'" class="aside length">
        سکوت <button type="button" class="icon" aria-label="کوتاه‌تر" title="کوتاه‌تر" @click="wait(entry.seconds - 0.1)"><Minus :size="16" aria-hidden="true" /></button><SecondsField :model-value="entry.seconds" label="طول سکوت" :least="SHORT" @update:model-value="wait" /><button type="button" class="icon" aria-label="بلندتر" title="بلندتر" @click="wait(entry.seconds + 0.1)"><Plus :size="16" aria-hidden="true" /></button>
      </p>
      <button v-else type="button" class="aside" @click="desk.pane = 'subject'">
        <template v-if="entry.kind === 'cue'">صدای صحنه: <b>{{ entry.label }}</b>، {{ fa(entry.seconds) }} ثانیه</template>
        <template v-else-if="entry.label">زمینه از این‌جا: <b>{{ entry.label }}</b></template>
        <template v-else>زمینه این‌جا تمام می‌شود</template>
        <span v-if="entry.label && !story.project.cueSounds[entry.id]" class="quiet">(هنوز صدا ندارد)</span>
      </button>
    </template>
    <button type="button" class="icon more" aria-haspopup="menu" aria-label="کارهای این خط" title="کارهای این خط (یا کلیک راست)" @click="openLineMenu"><EllipsisVertical :size="18" aria-hidden="true" /></button>
  </li>
</template>

<style scoped>
li { position: relative; display: grid; grid-template-columns: 1rem 2.75rem minmax(0, 1fr) auto; gap: 0 0.6rem; align-items: start; padding: 0.55rem 0.5rem; border-inline-start: 5px solid transparent; border-radius: 0.5rem; scroll-margin-block: 4rem; }
li:hover { background: color-mix(in srgb, var(--voice) 4%, transparent); }
.guess { background: var(--note); }
.chosen, .chosen:hover { border-color: var(--voice); background: color-mix(in srgb, var(--voice) 8%, transparent); }
.grip { align-self: center; color: var(--quiet); cursor: grab; }
.sound { display: grid; place-items: center; min-block-size: 2.75rem; block-size: 100%; align-content: start; }
.make, .working, .queued { display: grid; place-items: center; inline-size: 2.75rem; block-size: 2.75rem; }
.make { padding: 0; border: 2px dashed color-mix(in srgb, var(--voice) 45%, transparent); border-radius: 50%; background: none; color: light-dark(var(--voice), color-mix(in oklab, var(--voice) 45%, #fff)); }
.working { color: var(--glow); }
.queued { color: var(--quiet); }
.working svg { animation: turn 1.2s linear infinite; }
@keyframes turn { to { rotate: 1turn; } }
.joined { inline-size: 3px; block-size: 100%; border-radius: 2px; background: color-mix(in srgb, var(--voice) 25%, transparent); }
.words { display: grid; gap: 0.1rem; }
.who { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.35rem; font-size: 0.875rem; }
.who button { min-block-size: 1.75rem; padding: 0 0.4rem; border: 0; border-radius: 0.4rem; background: none; gap: 0.3rem; }
.who button:hover { background: var(--hover); }
.name { margin-inline-start: -0.4rem; font-weight: 800; font-size: 0.9375rem; }
.who .mood { color: var(--quiet); }
.who button > svg:last-child { opacity: 0; }
li:hover .who svg:last-child, .chosen .who svg:last-child, .who button:focus-visible svg:last-child { opacity: 0.7; }
.doubt, .over { display: inline-flex; align-items: center; gap: 0.3rem; }
.over { color: var(--accent); }
.text { font-size: 1.125rem; line-height: 2; }
.actions { margin-block: 0.25rem; }
.aside { justify-self: start; justify-content: start; min-block-size: 2.75rem; padding: 0; border: 0; background: none; color: var(--quiet); text-align: start; flex-wrap: wrap; gap: 0 0.35rem; }
.aside b { color: var(--text); }
.length { display: flex; align-items: center; gap: 0.25rem; }
.length .icon { inline-size: 2rem; min-block-size: 2rem; border-color: var(--line); }
@media (hover: hover) { .more, .grip { opacity: 0; } li:hover .more, li:hover .grip, .chosen .more, .chosen .grip, .more:focus-visible { opacity: 1; } }
@media (pointer: coarse) { .who button { min-block-size: 2.5rem; } }
@media (max-width: 40rem) { li { grid-template-columns: 2.75rem minmax(0, 1fr) auto; padding-inline: 0.25rem; } .grip { display: none; } .more { inline-size: 2rem; } }
</style>
