<script setup lang="ts">
import { Check, ExternalLink, Import } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { FoundSound, SoundSource } from '@/application/ports'
import { isFree, type Kind } from '@/domain/library/asset'
import { inEnglish } from '@/domain/library/soundWords'
import PlayButton from '../components/PlayButton.vue'
import { fa, clock } from '../digits'
import { donatedVoices, freesound, wikimedia } from '../services'
import { stored } from '../stored'
import { useLibrary } from '../stores/library'

/** Sounds on the internet that may be used in a story: searched in Persian or English, heard here, and brought into the library. */
const props = defineProps<{ query: string; kind?: Kind }>()
const library = useLibrary()
const keys = stored('ghessesaz-sound-keys', { freesound: '' })
type Place = 'commons' | 'freesound' | 'voices'
const place = ref<Place>(props.kind === 'voice' ? 'voices' : 'commons')
const PLACES: Record<Place, { name: string; about: string }> = {
  commons: { name: 'Wikimedia Commons', about: 'رایگان و بدون کلید؛ طبیعت، حیوانات، اشیا و موسیقی قدیمی' },
  freesound: { name: 'Freesound', about: 'بزرگ‌ترین مجموعهٔ افکت؛ یک کلید رایگان می‌خواهد' },
  voices: { name: 'صداهای اهدایی', about: 'داوطلب‌ها صدایشان را برای همین کار بخشیده‌اند (Kyutai، CC0). فارسی‌زبان نیستند و شاید لهجه داشته باشند.' },
}
const source = computed<SoundSource | undefined>(() => (place.value === 'commons' ? wikimedia : place.value === 'voices' ? donatedVoices : keys.value.freesound.trim() ? freesound(keys.value.freesound) : undefined))
/** Their words are English. What the dictionary does not know, the user can write in English. */
const english = ref('')
const onlyFree = ref(false)
const found = shallowRef<FoundSound[]>([])
const page = ref(0)
const more = ref(false)
const searching = ref(false)
const problem = ref('')
/** A first question for who does not know what there is. */
const IDEAS: Record<Kind, readonly string[]> = {
  voice: [],
  effect: ['در زدن', 'زنگ', 'قدم', 'شکستن شیشه', 'تشویق', 'خنده'],
  ambience: ['باران', 'رودخانه', 'جنگل', 'آتش', 'شب', 'دریا', 'بازار'],
  music: ['لالایی', 'پیانو', 'جعبه موسیقی', 'فلوت', 'سنتور', 'گیتار'],
}
const ideas = computed(() => (props.kind ? IDEAS[props.kind] : [...IDEAS.ambience.slice(0, 4), ...IDEAS.effect.slice(0, 3), ...IDEAS.music.slice(0, 2)]))
let search: AbortController | undefined

async function look(next = 0) {
  search?.abort()
  problem.value = ''
  if (!next) found.value = []
  if (!source.value || (place.value !== 'voices' && !english.value.trim())) return (searching.value = false)
  const mine = (search = new AbortController())
  searching.value = true
  try {
    const results = await source.value.search({ words: english.value.trim(), kind: props.kind, page: next }, mine.signal)
    if (mine.signal.aborted) return
    const known = new Set(found.value.map(({ id }) => id))
    found.value = [...found.value, ...results.filter(({ id }) => !known.has(id))]
    page.value = next
    more.value = results.length > 0
  } catch (error) {
    if (!mine.signal.aborted) problem.value = error instanceof TypeError ? 'به اینترنت یا این سایت نرسیدم. اتصال را ببین و دوباره بگرد.' : error instanceof Error ? error.message : String(error)
  } finally {
    if (search === mine) searching.value = false
  }
}
let wait = 0
watch([() => props.query, place, () => keys.value.freesound, () => props.kind], ([query], before) => {
  if (query !== before[0]) english.value = inEnglish(query)
  clearTimeout(wait)
  wait = window.setTimeout(look, 500)
}, { immediate: true })
onBeforeUnmount(() => (clearTimeout(wait), search?.abort()))

const shown = computed(() => (onlyFree.value ? found.value.filter(({ credit }) => isFree(credit)) : found.value))
const isHere = (id: string) => library.assets.some((asset) => asset.id === id)
async function take(sound: FoundSound) {
  const asset = await library.fetchFound(sound, props.kind)
  if (asset && library.wish) await library.use(asset)
}
/** Sites that cannot be searched from here; a file that was downloaded there is dropped into this window. */
const elsewhere = computed(() => {
  const words = encodeURIComponent(english.value.trim() || 'nature')
  return [
    ['Pixabay', `https://pixabay.com/sound-effects/search/${words}/`],
    ['Mixkit', `https://mixkit.co/free-sound-effects/discover/${words}/`],
    ['Openverse', `https://openverse.org/search/audio?q=${words}`],
    ['BBC (فقط شخصی و آموزشی)', `https://sound-effects.bbcrewind.co.uk/search?q=${words}`],
  ]
})
</script>

<template>
  <section class="found" aria-label="جست‌وجو در اینترنت">
    <div class="places" role="group" aria-label="کجا بگردم؟"><button v-for="({ name }, id) in PLACES" :key="id" type="button" class="choice" :aria-pressed="place === id" @click="place = id">{{ name }}</button></div>
    <p class="quiet">{{ PLACES[place].about }}</p>
    <label v-if="place === 'freesound'" class="key">کلید API از <a href="https://freesound.org/apiv2/apply" target="_blank" rel="noopener">freesound.org/apiv2/apply</a><input v-model.lazy="keys.freesound" type="password" dir="ltr" autocomplete="off" placeholder="API key" /></label>
    <form v-if="place !== 'voices'" class="ask" @submit.prevent="look()">
      <label>با این کلمه‌های انگلیسی می‌گردم<input v-model="english" dir="ltr" placeholder="rain on window" /></label>
      <button type="submit" :disabled="!english.trim() || !source">بگرد</button>
      <label class="free"><input v-model="onlyFree" type="checkbox" /> فقط بدون نیاز به نام بردن</label>
    </form>

    <div v-if="place !== 'voices' && !english.trim() && source" class="places" role="group" aria-label="پیشنهاد"><span class="quiet">مثلاً:</span><button v-for="idea in ideas" :key="idea" type="button" @click="(english = inEnglish(idea)), look()">{{ idea }}</button></div>

    <ul v-if="shown.length">
      <li v-for="sound in shown" :key="sound.id">
        <PlayButton :id="sound.id" :sound="sound.file" :label="`شنیدن ${sound.name}`" />
        <div class="what"><b dir="auto">{{ sound.name }}</b><span class="quiet"><template v-if="sound.seconds">{{ clock(sound.seconds) }}، </template><bdi>{{ sound.credit.creator ?? 'ناشناس' }}</bdi>، <bdi :class="{ free: isFree(sound.credit) }">{{ sound.credit.licence }}</bdi></span></div>
        <a class="button icon" :href="sound.credit.page" target="_blank" rel="noopener" :aria-label="`صفحهٔ ${sound.name}`" title="صفحهٔ اصلی"><ExternalLink :size="18" aria-hidden="true" /></a>
        <button type="button" :class="{ primary: library.wish }" :disabled="Boolean(library.busy) || (isHere(sound.id) && !library.wish)" @click="take(sound)"><component :is="isHere(sound.id) ? Check : Import" :size="18" aria-hidden="true" />{{ library.wish ? 'همین را بگذار' : isHere(sound.id) ? 'در کتابخانه است' : 'به کتابخانه' }}</button>
      </li>
    </ul>
    <p v-if="searching" role="status">می‌گردم…</p>
    <p v-else-if="problem" class="warn" role="alert">{{ problem }}</p>
    <p v-else-if="!shown.length && source && (english.trim() || place === 'voices')" class="quiet">{{ found.length ? 'همهٔ این‌ها نام بردن می‌خواهند.' : 'چیزی پیدا نشد. با کلمه‌ای ساده‌تر بگرد.' }}</p>
    <p v-else-if="!english.trim() && query.trim() && place !== 'voices'" class="quiet">معنی «{{ query }}» را نمی‌دانم؛ بالا انگلیسی‌اش را بنویس.</p>
    <button v-if="more && !searching && found.length" type="button" class="next" @click="look(page + 1)">بیشتر ({{ fa(found.length) }} تا این‌جاست)</button>
    <p class="quiet elsewhere">جاهای دیگر، در برگهٔ تازه: <a v-for="[name, address] in elsewhere" :key="name" :href="address" target="_blank" rel="noopener">{{ name }}</a> فایلش را بگیر و همین‌جا رها کن. شرط استفاده را در همان سایت بخوان.</p>
  </section>
</template>

<style scoped>
.found { display: grid; align-content: start; gap: 0.75rem; min-inline-size: 0; }
.places { align-items: center; display: flex; flex-wrap: wrap; gap: 0.35rem; }
.ask { display: flex; flex-wrap: wrap; align-items: end; gap: 0.5rem 0.75rem; }
.ask label:not(.free) { display: grid; flex: 1 1 14rem; font-size: 0.8125rem; }
.free { display: flex; align-items: center; gap: 0.4rem; min-block-size: 2.4rem; }
bdi.free { display: inline; color: var(--good); font-weight: 700; }
.ask input[type='checkbox'] { inline-size: 1.1rem; min-block-size: 1.1rem; }
.key { display: grid; gap: 0.25rem; max-inline-size: 28rem; }
li { display: flex; align-items: center; gap: 0.6rem; padding-block: 0.4rem; }
li + li { border-block-start: 1px solid var(--line); }
.what { flex: 1; min-inline-size: 0; display: grid; line-height: 1.6; }
.what b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
.what span { font-size: 0.8125rem; }
.next { justify-self: center; }
.elsewhere a { margin-inline-end: 0.75rem; }
@media (max-width: 40rem) { li { flex-wrap: wrap; } .what { flex-basis: calc(100% - 4rem); } li > .button.icon { margin-inline-start: auto; } }
</style>
