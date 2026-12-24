<script setup lang="ts">
import { Check, Download, ExternalLink, Star, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import { isFree, KIND_IDS, KINDS, type Asset, type Kind } from '@/domain/library/asset'
import { MOOD_IDS, MOODS, type Mood } from '@/domain/story/mood'
import { wav } from '@/infrastructure/audio/codec'
import { confirmed } from '../ask'
import { fa } from '../digits'
import { download } from '../download'
import { useLibrary } from '../stores/library'
import TagsInput from './TagsInput.vue'

/** What is known about the chosen sounds, to be put in order. With several of them, a change is made to all. */
const props = defineProps<{ chosen: readonly Asset[]; known: readonly string[] }>()
const library = useLibrary()
const ids = computed(() => props.chosen.map(({ id }) => id))
const only = computed(() => (props.chosen.length === 1 ? props.chosen[0] : undefined))
const same = <T,>(read: (asset: Asset) => T) => (props.chosen.every((asset) => read(asset) === read(props.chosen[0]!)) ? read(props.chosen[0]!) : undefined)
/** The tags that all of them have. */
const shared = computed(() => props.chosen[0]!.tags.filter((tag) => props.chosen.every(({ tags }) => tags.includes(tag))))
const own = computed(() => props.chosen.filter(library.isOwn))

const change = (by: Partial<Asset>) => library.edit(ids.value, () => by)
const value = (event: Event) => (event.target as HTMLInputElement).value
function retag(tags: string[]) {
  const gone = shared.value.filter((tag) => !tags.includes(tag))
  return library.edit(ids.value, (asset) => ({ tags: [...new Set([...asset.tags.filter((tag) => !gone.includes(tag)), ...tags])] }))
}
async function remove() {
  const what = own.value.length === 1 ? `«${own.value[0]!.name}»` : `${fa(own.value.length)} صدا`
  if (await confirmed(`${what} از کتابخانه پاک شود؟`, 'پاک کن', 'در قصه‌هایی که از آن استفاده کرده‌ای می‌ماند.')) await library.remove(own.value.map(({ id }) => id))
}
const save = async (asset: Asset) => download(wav(await library.soundOf(asset)), `${asset.name.replace(/[\\/:*?"<>|]/g, ' ')}.wav`)
</script>

<template>
  <div class="details">
    <h3>{{ only ? only.name : `${fa(chosen.length)} صدا با هم` }}</h3>
    <button v-if="only && library.wish" type="button" class="primary" @click="library.use(only)"><Check :size="18" aria-hidden="true" />همین را بگذار</button>
    <label v-if="only">نام<input :value="only.name" @change="change({ name: value($event).trim() || only.name })" /></label>
    <label>برای چیست؟<select :value="same((asset) => asset.kind) ?? ''" @change="change({ kind: value($event) as Kind })"><option v-if="!same((asset) => asset.kind)" value="" disabled>چند نوع</option><option v-for="kind in KIND_IDS" :key="kind" :value="kind">{{ KINDS[kind] }}</option></select></label>
    <label v-if="same((asset) => asset.kind) === 'voice'">لحن<select :value="same((asset) => asset.mood) ?? ''" @change="change({ mood: (value($event) || undefined) as Mood | undefined })"><option value="">نمی‌دانم</option><option v-for="mood in MOOD_IDS" :key="mood" :value="mood">{{ MOODS[mood] }}</option></select></label>
    <div class="field"><span>تگ‌ها{{ only ? '' : ' (آن‌هایی که همه دارند)' }}</span><TagsInput :tags="shared" :known="known" @change="retag" /></div>
    <div class="actions">
      <button type="button" :aria-pressed="same((asset) => asset.favourite) === true" class="choice" @click="change({ favourite: !same((asset) => asset.favourite) })"><Star :size="18" aria-hidden="true" />برگزیده</button>
      <button v-if="only" type="button" @click="save(only)"><Download :size="18" aria-hidden="true" />WAV</button>
      <button v-if="own.length" type="button" class="bare warn" @click="remove"><Trash2 :size="18" aria-hidden="true" />پاک کن</button>
    </div>
    <div v-if="only?.credit" class="credit">
      <p><b dir="auto">{{ only.credit.creator ?? 'سازندهٔ ناشناس' }}</b>، {{ only.credit.licence }}</p>
      <p class="quiet">{{ isFree(only.credit) ? 'استفاده آزاد است و نام بردن لازم نیست.' : 'نام سازنده باید همراه قصه بیاید. برنامه آن را در «خروجی ← نام سازندگان صداها» می‌نویسد.' }}</p>
      <a v-if="only.credit.page" :href="only.credit.page" target="_blank" rel="noopener"><ExternalLink :size="16" aria-hidden="true" /> صفحهٔ اصلی</a>
    </div>
    <p v-else-if="only?.file" class="quiet">با برنامه آمده است.</p>
  </div>
</template>

<style scoped>
.details { display: grid; align-content: start; gap: 0.9rem; }
h3 { overflow-wrap: anywhere; }
label, .field { display: grid; gap: 0.25rem; font-weight: 600; }
label > *, .field > div { font-weight: 400; }
.credit { padding: 0.75rem; border-radius: 0.6rem; background: var(--note); }
</style>
