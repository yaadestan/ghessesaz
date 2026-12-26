<script setup lang="ts">
import { Sparkles } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { KINDS, type Kind } from '@/domain/library/asset'
import { FEELINGS, INSTRUMENTS, musicPrompt, PARTS, soundPrompt, type Feeling, type Instrument, type Makeable, type Part } from '@/domain/library/soundBrief'
import { INFLUENCES, LENGTHS, MAKER_TAGS, VERSIONS } from '@/domain/library/soundMakers'
import AccountCredit from '../components/AccountCredit.vue'
import SoundMakerChoice from '../components/SoundMakerChoice.vue'
import { fa } from '../digits'
import { keepEnter } from '../enter'
import { synthesize } from '../services'
import { FOLEY, type Foley } from '@/domain/synthesis/foley'
import { useLibrary } from '../stores/library'
import { useSettings } from '../stores/settings'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import { KIND_ICONS } from './kinds'

/** A sound or a piece of music: made by the program itself, free and simple, or by a model from a description that the script or the choices write and the user can change. */
const props = defineProps<{ query: string; kind?: Kind; part?: Part }>()
const emit = defineEmits<{ made: [count: number] }>()
const library = useLibrary()
const settings = useSettings()
const sounds = useSounds()
const story = useStory()
/** What the script says about the music of a place. */
const noteOf = (place: Part) => story.project.notes.music[place]

const MAKEABLE: readonly Makeable[] = ['music', 'effect', 'ambience']
const MAKERS = { program: 'سازهای ساده و آماده، رایگان', model: 'هوش مصنوعی، از روی توصیف' } as const
const maker = ref<keyof typeof MAKERS>(props.part && noteOf(props.part) && settings.canMakeSounds ? 'model' : 'program')
const kind = ref<Makeable>(props.kind && props.kind !== 'voice' ? props.kind : 'music')
const part = ref<Part>(props.part ?? 'intro')
const feeling = ref<Feeling>('playful')
const instrument = ref<Instrument>('box')
const words = ref(props.query)
/** What the program can make of the wanted kind; the one that was asked for comes first. */
const makeable = computed(() => (Object.keys(FOLEY) as Foley[]).filter((id) => FOLEY[id][1] === (kind.value === 'ambience')))
const foley = ref<Foley>('rain')
const prompt = ref('')
const length = ref(12)
/** The music follows the script until the user chooses a feeling or an instrument. */
const asWritten = ref(true)
const note = computed(() => (kind.value === 'music' && asWritten.value ? noteOf(part.value) : undefined))

watch(() => props.kind, (now) => now && now !== 'voice' && (kind.value = now))
const usual = () => (kind.value === 'music' ? (note.value?.seconds ?? PARTS[part.value][1]) : maker.value === 'program' ? FOLEY[foley.value][2] : kind.value === 'effect' ? 3 : 20)
watch(makeable, (now) => (foley.value = now.find((id) => words.value.includes(FOLEY[id][0])) ?? now[0]!), { immediate: true })
watch([kind, part, maker, foley], () => (length.value = usual()), { immediate: true })
watch([kind, part, feeling, instrument, words, note], () => (prompt.value = kind.value === 'music' ? (note.value?.prompt ?? musicPrompt(part.value, feeling.value, instrument.value)) : soundPrompt(words.value, kind.value)), { immediate: true })

const name = computed(() => (maker.value === 'model' && note.value ? note.value.name : kind.value === 'music' ? `${PARTS[part.value][0]}، ${FEELINGS[feeling.value][0]}، ${INSTRUMENTS[instrument.value][0]}` : maker.value === 'program' ? FOLEY[foley.value][0] : words.value.trim() || KINDS[kind.value]))
/** ElevenLabs can be told more: how closely to follow, and whether the end flows into the start. */
const eleven = computed(() => maker.value === 'model' && settings.soundMaker === 'elevenlabs')
const influence = ref<number>(0.3)
const looped = ref(false)
watch([kind, part], () => (looped.value = kind.value === 'ambience' || (kind.value === 'music' && part.value === 'music')), { immediate: true })
const versions = ref<number>(1)
const count = computed(() => (maker.value === 'model' && settings.soundMaker !== 'computer' ? versions.value : 1))
const request = computed(() => ({ kind: kind.value, prompt: prompt.value, seconds: length.value, loop: looped.value, ...(eleven.value && kind.value !== 'music' && { influence: influence.value }) }))
const price = computed(() => (maker.value === 'program' ? 'رایگان و بدون اینترنت. هر بار یکی دیگر می‌سازد؛ ساده‌تر از کار آهنگساز است.' : sounds.priceOf(Array.from({ length: count.value }, () => request.value))))
const ready = computed(() => maker.value === 'program' || Boolean(prompt.value.trim() && settings.canMakeSounds))
const making = ref(false)
async function make() {
  // Another work of the library may end while this one goes on: a second click would pay twice.
  if (making.value) return
  making.value = true
  let kept = 0
  const [wanted, total, seconds] = [{ ...request.value }, count.value, length.value]
  const by = {
    name: name.value,
    kind: kind.value,
    ...(maker.value === 'model' && { prompt: prompt.value }),
    tags: [maker.value === 'program' ? 'ساختهٔ برنامه' : MAKER_TAGS[settings.soundMaker], ...(kind.value === 'music' && !(maker.value === 'model' && note.value) ? [FEELINGS[feeling.value][0], INSTRUMENTS[instrument.value][0]] : [])],
  }
  await library.attempt(`ساختن «${name.value}»`, async () => {
    if (maker.value === 'program') {
      const seed = Math.floor(Math.random() * 1e9)
      await library.keep(await synthesize(kind.value === 'music' ? { part: part.value, feeling: feeling.value, instrument: instrument.value, seconds, seed } : { foley: foley.value, seconds, seed }), by)
      return void (kept = 1)
    }
    const generator = await sounds.readyGenerator([wanted])
    if (!generator) return
    // Each version is paid for, so it is kept as soon as it is there.
    while (kept < total) {
      await library.keep(await generator.generate(wanted), total > 1 ? { ...by, name: `${by.name} (نسخهٔ ${fa(kept + 1)})` } : by)
      kept++
    }
  }).finally(() => (making.value = false))
  if (kept) emit('made', kept)
}
</script>

<template>
  <form class="make" @submit.prevent="make" @keydown.enter="keepEnter">
    <fieldset><legend>چه کسی بسازد؟</legend><button v-for="(title, id) in MAKERS" :key="id" type="button" class="choice" :aria-pressed="maker === id" @click="maker = id">{{ title }}</button></fieldset>
    <SoundMakerChoice v-if="maker === 'model'" />
    <fieldset><legend>چه بسازم؟</legend><button v-for="id in MAKEABLE" :key="id" type="button" class="choice" :aria-pressed="kind === id" @click="kind = id"><component :is="KIND_ICONS[id]" :size="18" aria-hidden="true" />{{ KINDS[id] }}</button></fieldset>
    <template v-if="kind === 'music'">
      <fieldset><legend>برای کجا؟</legend><button v-for="([title], id) in PARTS" :key="id" type="button" class="choice" :aria-pressed="part === id" @click="part = id">{{ title }}</button></fieldset>
      <fieldset><legend>چه حسی؟</legend><button v-for="([title], id) in FEELINGS" :key="id" type="button" class="choice" :aria-pressed="!(maker === 'model' && note) && feeling === id" @click="(asWritten = false), (feeling = id)">{{ title }}</button></fieldset>
      <fieldset><legend>با چه سازی؟</legend><button v-for="([title], id) in INSTRUMENTS" :key="id" type="button" class="choice" :aria-pressed="!(maker === 'model' && note) && instrument === id" @click="(asWritten = false), (instrument = id)">{{ title }}</button></fieldset>
    </template>
    <fieldset v-else-if="maker === 'program'"><legend>صدای چه؟</legend><button v-for="id in makeable" :key="id" type="button" class="choice" :aria-pressed="foley === id" @click="foley = id">{{ FOLEY[id][0] }}</button></fieldset>
    <label v-else>صدای چه؟<input v-model="words" placeholder="مثلاً: در چوبی، باران روی شیروانی" /></label>
    <label v-if="maker === 'model'">توصیفی که فرستاده می‌شود (انگلیسی بهتر جواب می‌دهد)<textarea v-model="prompt" dir="auto" rows="3" maxlength="450" placeholder="an old wooden door creaks open slowly" /></label>
    <template v-if="eleven && kind !== 'music'">
      <fieldset><legend>چقدر به توصیف پایبند باشد؟</legend><button v-for="[value, title] in INFLUENCES" :key="value" type="button" class="choice" :aria-pressed="influence === value" @click="influence = value">{{ title }}</button></fieldset>
    </template>
    <label v-if="eleven" class="check"><input v-model="looped" type="checkbox" /> تکرارشونده (سر و تهش بی‌درز به هم برسد)</label>
    <fieldset v-if="maker === 'model' && settings.soundMaker !== 'computer'"><legend>چند نسخه، تا بهترینش را برداری؟</legend><button v-for="n in VERSIONS" :key="n" type="button" class="choice" :aria-pressed="versions === n" @click="versions = n">{{ fa(n) }}</button></fieldset>
    <AccountCredit v-if="eleven" />
    <label class="length">چند ثانیه؟ <b>{{ fa(length) }}</b><input v-model.number="length" type="range" dir="ltr" :step="kind === 'effect' ? 0.1 : 1" :min="LENGTHS[kind][0]" :max="LENGTHS[kind][1]" /></label>
    <div class="actions"><button type="submit" class="primary" :disabled="!ready || making || Boolean(library.busy)"><Sparkles :size="18" aria-hidden="true" />{{ sounds.loading || (making || library.busy ? 'صبر کن…' : 'بساز') }}</button><span class="quiet">{{ price }}</span></div>
  </form>
</template>

<style scoped>
.make { display: grid; align-content: start; gap: 1.1rem; }
fieldset { display: flex; flex-wrap: wrap; gap: 0.35rem; min-inline-size: 0; border: 0; }
legend { margin-block-end: 0.35rem; }
label { display: grid; gap: 0.3rem; font-weight: 800; }
label input, label textarea { font-weight: 400; }
.check { display: flex; align-items: center; gap: 0.5rem; min-block-size: 2.75rem; font-weight: 400; }
.check input { flex: none; inline-size: 1.3rem; min-block-size: 1.3rem; }
.length { grid-template-columns: auto 3rem minmax(8rem, 20rem); align-items: center; gap: 0.75rem; }
</style>
