<script setup lang="ts">
import { AudioLines, Hammer, Mic, RefreshCw, Sparkles, Square } from '@lucide/vue'
import { computed, ref } from 'vue'
import { actingCost } from '@/application/castVoices'
import { clipOf, validTakes } from '@/application/project'
import { COMPLAINTS, type Complaint } from '@/domain/production/revision'
import type { Segment } from '@/domain/production/segment'
import { isSound, OWN_VOICE, type Take } from '@/domain/production/take'
import { plainText } from '@/domain/story/delivery'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import type { Speech } from '@/domain/story/story'
import { hasWord } from '@/domain/text/lexicon'
import { askText } from '../ask'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import RestChoice from '../components/RestChoice.vue'
import { fa } from '../digits'
import { openMenu } from '../menu/menu'
import { MOOD_ICONS } from '../moodIcons'
import LineWords from '../pronunciation/LineWords.vue'
import WordEditor from '../pronunciation/WordEditor.vue'
import WordPace from '../pronunciation/WordPace.vue'
import { useChanger } from '../stores/changer'
import { useDesk } from '../stores/desk'
import { useImprove } from '../stores/improve'
import { useRecorder } from '../stores/recorder'
import { useSameVoice } from '../stores/sameVoice'
import { useProduction } from '../stores/production'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import PlaceSliders from './PlaceSliders.vue'
import { useMenus } from './useMenus'

/** One line: who says it, how, which of its takes is used, and what to do when something is wrong. */
const props = defineProps<{ line: Speech; segment: Segment }>()
const NEW = '+'
const story = useStory()
const desk = useDesk()
const production = useProduction()
const studio = useStudio()
const menus = useMenus()
const sameVoice = useSameVoice()
const recorder = useRecorder()
const recording = computed(() => recorder.recording === props.segment.id)
const improve = useImprove()
const changer = useChanger()
const nameOf = (take: Take) => `${take.voiceId === OWN_VOICE ? 'ضبط خودم' : take.by ? 'ElevenLabs' : 'برداشت'} ${fa(take.seed)}`
/** Pokka takes the feeling from a clip, so a mood without its own clip sounds like the closest one. */
const sample = computed(() => (production.paid ? undefined : clipOf(story.project, props.line.speaker, props.line.mood)))
const borrowed = computed(() => (sample.value && !story.project.tracks[props.line.speaker]?.steady && sample.value.mood !== props.line.mood && props.line.mood !== 'neutral' ? sample.value.mood : undefined))

const takes = computed(() => validTakes(story.project, props.segment))
const used = computed(() => story.chosen.get(props.segment.id))
const pinned = computed(() => props.segment.id in story.project.pins)
const text = computed(() => plainText(props.segment.text))
const verdict = (take: Take) => (take.voiceId === OWN_VOICE ? 'صدای خودت' : isSound(take) ? 'درست خوانده' : take.hiss ? 'نویز دارد' : `شنیدم: «${take.heard}»`)

async function assign(event: Event) {
  const select = event.target as HTMLSelectElement
  const speaker = select.value === NEW ? await askText('نام نقش تازه', 'اضافه کن') : select.value
  if (speaker) await story.editEntry<Speech>(props.line.id, { speaker, certain: true })
  else select.value = props.line.speaker
}

/** The finished lines that have the word whose pronunciation is being changed. */
const withWord = computed(() => story.segments.filter((segment) => story.chosen.has(segment.id) && hasWord(plainText(segment.text), desk.word)))
async function remake(save: () => void, segments: readonly Segment[]) {
  save()
  await production.remake(segments)
}
const affected = (scope: 'here' | 'everywhere') => (scope === 'everywhere' ? withWord.value : used.value ? [props.segment] : [])
const sayHere = (use: string | undefined) => desk.spot && story.sayHere(props.segment, desk.spot.word, desk.spot.nth, use)

const wish = ref(story.project.wishes[props.segment.id] ?? '')
async function direct() {
  await story.wish(props.segment.id, wish.value)
  await production.again(props.segment)
}
</script>

<template>
  <div class="line" :style="{ '--voice': inkOf(line.speaker, story.characters) }">
    <label class="who">گوینده
      <select class="voice" :value="line.speaker" @change="assign">
        <option v-for="name in story.characters" :key="name">{{ name }}</option>
        <option :value="NEW">نقش تازه…</option>
      </select>
    </label>

    <fieldset class="moods">
      <legend>لحن</legend>
      <button v-for="mood in MOOD_IDS" :key="mood" type="button" class="choice" :aria-pressed="line.mood === mood" @click="story.editEntry<Speech>(line.id, { mood })"><component :is="MOOD_ICONS[mood]" :size="18" aria-hidden="true" />{{ MOODS[mood] }}</button>
      <p v-if="sample && !borrowed" class="from"><PlayButton :id="sample.id" :sound="sample.audio" :label="`شنیدن نمونهٔ ${MOODS[sample.mood]} ${line.speaker}`" />از روی نمونهٔ «{{ MOODS[sample.mood] }}» {{ line.speaker }} گفته می‌شود.</p>
      <div v-if="borrowed" class="notice"><p>{{ line.speaker }} نمونهٔ «{{ MOODS[line.mood] }}» ندارد؛ فعلاً با صدای «{{ MOODS[borrowed] }}» حرف می‌زند.</p><button type="button" @click="sameVoice.open(line.speaker, line.mood)"><Sparkles :size="18" aria-hidden="true" />از همین صدا بساز</button></div>
    </fieldset>

    <fieldset>
      <legend>صدای این جمله</legend>
      <ul v-if="takes.length" role="radiogroup" aria-label="برداشت‌ها">
        <li v-for="take in takes" :key="take.seed" :class="{ used: take === used }" @contextmenu="openMenu($event, nameOf(take), menus.takeMenu(segment, take))">
          <PlayButton :id="`${segment.id}#${take.seed}`" :sound="() => story.heard(segment.id, take)" :label="`شنیدن ${nameOf(take)}`" />
          <button type="button" role="radio" :aria-checked="take === used" @click="story.pin(segment.id, take.seed)"><b>{{ nameOf(take) }}</b><span :class="isSound(take) ? 'quiet' : 'warn'">{{ verdict(take) }}{{ take === used ? (pinned ? '؛ انتخاب تو' : '؛ انتخاب برنامه') : '' }}</span></button>
        </li>
      </ul>
      <p v-else class="quiet">هنوز ساخته نشده است.</p>
      <div class="actions">
        <button v-if="takes.length" type="button" @click="production.more(segment)"><RefreshCw :size="18" aria-hidden="true" />چند برداشت دیگر</button>
        <button v-else type="button" class="primary" :disabled="Boolean(production.missing)" @click="production.makeOne(segment)"><Hammer :size="18" aria-hidden="true" />همین را بساز</button>
        <button type="button" :class="{ live: recording }" :disabled="Boolean(recorder.recording) && !recording" @click="recorder.toggle(segment)"><component :is="recording ? Square : Mic" :size="18" aria-hidden="true" />{{ recording ? 'پایان ضبط' : 'خودم می‌گویم' }}</button>
        <button v-for="{ cost } in improve.priced([segment])" :key="cost" type="button" @click="improve.show([segment])"><Sparkles :size="18" aria-hidden="true" />این جمله با ElevenLabs ({{ fa(cost) }} واحد)</button>
        <button type="button" @click="changer.show(segment)"><AudioLines :size="18" aria-hidden="true" />بازی خودم با صدای نقش…</button>
        <button v-if="pinned" type="button" class="bare" @click="story.pin(segment.id, undefined)">برنامه انتخاب کند</button>
      </div>
      <p v-if="recording" role="status">بگو: <b>{{ text }}</b></p>
      <p v-if="recorder.error" class="warn" role="alert">{{ recorder.error }}</p>
      <p v-if="!takes.length && production.missing" class="quiet">{{ production.missing }}</p>
    </fieldset>

    <fieldset v-if="used">
      <legend>ایرادش چیست؟</legend>
      <p class="quiet">برداشت بهتری می‌آید، یا اگر نباشد ساخته می‌شود.</p>
      <div class="actions"><button v-for="(name, id) in COMPLAINTS" :key="id" type="button" @click="production.complain(segment, id as Complaint)">{{ name }}</button></div>
    </fieldset>

    <form v-if="production.paid" @submit.prevent="direct">
      <label>به بازیگر ElevenLabs بگو<input v-model="wish" placeholder="مثلاً: laughs softly at the end" /></label>
      <button type="submit" :disabled="!wish.trim()"><Sparkles :size="18" aria-hidden="true" />با این توضیح بساز</button>
      <span class="quiet">حدود {{ fa(actingCost([segment])) }} کاراکتر از اعتبارت</span>
    </form>

    <fieldset v-if="used?.words">
      <legend>مکث‌های این جمله</legend>
      <RestChoice :model-value="story.project.edits[segment.id]?.rests" label="مکث‌های این جمله" usual="مثل کل قصه" @update:model-value="studio.setRests(segment.id, $event)" />
    </fieldset>

    <fieldset id="pronunciation">
      <legend>تلفظ و کشش کلمه‌ها</legend>
      <p class="quiet">روی کلمه‌ای بزن که باید جور دیگری گفته شود.</p>
      <LineWords v-model="desk.spot" :text="text" :said="segment.said" class="say" />
      <WordEditor v-if="desk.spot" :key="`${desk.spot.word}${desk.spot.nth}`" :word="desk.spot.word" :nth="desk.spot.nth" :said="segment.said" :performer="story.project.performer" :sentence="text" :sample="clipOf(story.project, line.speaker, line.mood)" @here="sayHere" @saved="desk.spot = undefined">
        <template #default="{ save, usable, scope }">
          <button v-if="affected(scope).length" class="primary" type="button" :disabled="!usable" @click="remake(save, affected(scope))">ذخیره و دوباره بساز{{ affected(scope).length > 1 ? ` (${fa(affected(scope).length)} جمله)` : '' }}</button>
          <button type="submit" :class="{ primary: !affected(scope).length }" :disabled="!usable">{{ affected(scope).length ? 'فقط ذخیره' : 'ذخیره' }}</button>
        </template>
      </WordEditor>
      <WordPace v-if="desk.spot && used" :segment="segment" :take="used" :sentence="text" :word="desk.spot.word" :nth="desk.spot.nth" />
      <p v-else-if="desk.spot" class="quiet">وقتی صدای جمله ساخته شد، این‌جا می‌توانی «{{ desk.spot.word }}» را کشیده‌تر یا تندتر کنی.</p>
    </fieldset>

    <PlaceSliders :id="segment.id" />
  </div>
</template>

<style scoped>
.line { display: grid; gap: 1.5rem; min-inline-size: 0; }
fieldset { display: grid; gap: 0.6rem; min-inline-size: 0; border: 0; }
.who { display: flex; align-items: center; gap: 0.75rem; font-weight: 800; }
.who select { flex: 1; font-weight: 800; }
.moods { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.moods legend { margin-block-end: 0.4rem; }
.from { display: flex; align-items: center; gap: 0.5rem; inline-size: 100%; }
.moods .choice { padding-inline: 0.65rem; }
li { display: flex; align-items: center; gap: 0.5rem; padding: 0.3rem; border-radius: 0.6rem; }
li [role='radio'] { flex: 1; min-inline-size: 0; display: grid; justify-content: stretch; justify-items: start; gap: 0; padding: 0.1rem 0.5rem; border: 0; background: none; text-align: start; line-height: 1.6; }
li span { font-size: 0.8125rem; }
.used { background: var(--note); }
.say { font-size: 1.125rem; line-height: 2.2; }
.live { background: var(--pomegranate); border-color: var(--pomegranate); color: #fff; }
form { display: grid; gap: 0.5rem; justify-items: start; }
form label { display: grid; gap: 0.25rem; inline-size: 100%; font-weight: 800; }
form input { font-weight: 400; }
</style>
