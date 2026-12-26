<script setup lang="ts">
import { Archive, Download, FolderOpen, EllipsisVertical, FileUp, FolderUp, Globe, LibraryBig, Mic, PencilLine, Search, Sparkles, Square, Star, Trash2, X } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { KIND_IDS, KINDS, type Asset, type Kind } from '@/domain/library/asset'
import { searchAssets, tagsOf, type Order } from '@/domain/library/search'
import type { Placed } from '@/domain/library/voiceFolder'
import { MOODS } from '@/domain/story/mood'
import { NO_MICROPHONE, useMicrophone } from '../microphone'
import { chosenFiles, droppedFiles } from '@/infrastructure/storage/droppedFiles'
import { askText } from '../ask'
import PlayButton from '../components/PlayButton.vue'
import { clock, fa } from '../digits'
import { download } from '../download'
import { openMenu, when } from '../menu/menu'
import { usePlayer } from '../player'
import { voiceFolder } from '../services'
import { useLibrary } from '../stores/library'
import { useSettings } from '../stores/settings'
import AssetDetails from './AssetDetails.vue'
import FoundSounds from './FoundSounds.vue'
import MakeSound from './MakeSound.vue'
import { KIND_ICONS } from './kinds'
import { removeAsked } from './removeAsked'

/** All sounds of the user in one place: search, sort, tag, and look for new ones on the internet. The studio opens the same view to fill a place in a story. */
const library = useLibrary()
const settings = useSettings()
const { toggle, playing, stop } = usePlayer()
const query = ref(library.wish?.query ?? '')
const kind = ref<Kind | undefined>(library.wish?.kind)
const favourite = ref(false)
const tags = ref<string[]>([])
const order = ref<Order>('new')
const place = ref<'mine' | 'online' | 'make'>('mine')
const ORDERS: Record<Order, string> = { new: 'تازه‌ترین', used: 'آخرین استفاده', name: 'نام', short: 'کوتاه‌ترین' }
const MOST_TAGS = 24
const field = useTemplateRef<HTMLInputElement>('field')

const shown = computed(() => searchAssets(library.assets, query.value, { kind: kind.value, favourite: favourite.value, tags: tags.value }, order.value))
const inKind = computed(() => library.assets.filter((asset) => !kind.value || asset.kind === kind.value))
const known = computed(() => tagsOf(library.assets))
const offered = computed(() => [...new Set([...tags.value, ...tagsOf(inKind.value)])].slice(0, MOST_TAGS))
const countOf = (id: Kind) => library.assets.filter((asset) => asset.kind === id).length
watch(kind, () => (tags.value = []))

// Choosing one, or several with Ctrl and Shift
const picked = ref<string[]>([])
let anchor = ''
const chosen = computed(() => library.assets.filter(({ id }) => picked.value.includes(id)))
function pick(asset: Asset, event?: MouseEvent | KeyboardEvent) {
  const all = shown.value.map(({ id }) => id)
  if (event?.shiftKey && anchor) {
    const [from, to] = [all.indexOf(anchor), all.indexOf(asset.id)].sort((a, b) => a - b)
    picked.value = all.slice(Math.max(0, from!), to! + 1)
  } else if (event && (event.ctrlKey || event.metaKey)) picked.value = picked.value.includes(asset.id) ? picked.value.filter((id) => id !== asset.id) : [...picked.value, asset.id]
  else picked.value = [asset.id]
  if (!event?.shiftKey) anchor = asset.id
}
const star = (asset: Asset) => library.edit([asset.id], ({ favourite: now }) => ({ favourite: !now }))
const listen = async (asset: Asset) => toggle(asset.id, playing.value === asset.id ? '' : await library.soundOf(asset))

function menu(event: Event, asset: Asset) {
  if (!picked.value.includes(asset.id)) pick(asset)
  const ids = [...picked.value]
  const many = ids.length > 1
  openMenu(event, many ? `${fa(ids.length)} صدا` : asset.name, [
    { items: [...when(library.wish && !many, { name: 'همین را بگذار', icon: LibraryBig, run: () => library.use(asset) }), { name: asset.favourite ? 'دیگر برگزیده نباشد' : 'برگزیده', icon: Star, run: () => library.edit(ids, () => ({ favourite: !asset.favourite })) },
      ...when(!many, { name: 'تغییر نام', icon: PencilLine, keys: 'F2', run: () => rename(asset) })] },
    { title: 'برای چیست؟', items: KIND_IDS.map((id) => ({ name: KINDS[id], icon: KIND_ICONS[id], checked: !many && asset.kind === id, run: () => library.edit(ids, () => ({ kind: id })) })) },
    { items: when(chosen.value.every(library.isOwn), { name: 'پاک کن', icon: Trash2, bad: true, run: () => removeAsked(library, chosen.value) }) },
  ])
}
async function rename(asset: Asset) {
  const name = await askText('نام تازه', 'عوض کن', asset.name)
  if (name) await library.edit([asset.id], () => ({ name }))
}

/** The keys of a list: arrows walk, Space listens, Enter takes. */
function press(event: KeyboardEvent, asset: Asset) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  const acts: Record<string, () => unknown> = { ' ': () => listen(asset), Enter: () => (library.wish ? library.use(asset) : pick(asset)), F2: () => rename(asset), '*': () => star(asset) }
  if (step) {
    const next = shown.value[shown.value.indexOf(asset) + step]
    if (next) {
      pick(next, event.shiftKey ? event : undefined)
      document.getElementById(`asset-${next.id}`)?.focus()
    }
  } else if (acts[event.key]) acts[event.key]!()
  else return
  event.preventDefault()
}

// New sounds
const over = ref(false)
const { listening, ...microphone } = useMicrophone()
async function bring(files: readonly Placed<File>[]) {
  const added = await library.bring(files, library.wish?.kind)
  if (added?.length) show(added)
}
function show(added: readonly Asset[]) {
  place.value = 'mine'
  query.value = ''
  tags.value = []
  favourite.value = false
  if (added.some((asset) => asset.kind !== kind.value)) kind.value = library.wish?.kind
  picked.value = added.map(({ id }) => id)
}
/** What was just made comes first in the library, and is heard; several versions are all chosen. */
function made(count: number) {
  const newest = library.assets[0]
  if (!newest) return
  show(library.assets.slice(0, count))
  void listen(newest)
}
const chooseFiles = (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = chosenFiles(input.files ?? [])
  input.value = ''
  return bring(files)
}
const drop = async (event: DragEvent) => {
  over.value = false
  if (event.dataTransfer) await bring(await droppedFiles(event.dataTransfer))
}
/** The folder of voices of this computer; whoever comes back from its window finds here what was put into it. */
const openFolder = () => library.attempt('باز کردن پوشه', () => voiceFolder.show())
const readFolder = () => settings.engineFound && !library.busy && library.refreshFolder()
async function record() {
  try {
    if (!listening.value) return void (await microphone.start())
    const recording = await microphone.stop()
    if (!recording) return
    const name = await askText('نام این صدا', 'نگه دار', 'ضبط من')
    if (name) show([await library.keep(recording, { name, kind: library.wish?.kind ?? kind.value ?? 'voice' })])
  } catch {
    microphone.drop()
    library.error = NO_MICROPHONE
  }
}
const backup = async () => download(await library.save(), 'کتابخانهٔ صدا.ghessesaz')
function restore(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void library.restore(file)
}

onMounted(async () => {
  await library.open()
  void readFolder()
  addEventListener('focus', readFolder)
  // A question that the library cannot answer goes to the internet at once.
  if (library.wish && query.value && !shown.value.length) place.value = 'online'
  // On a phone this would bring up the keyboard over the sounds.
  if (!matchMedia('(pointer: coarse)').matches) field.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  stop()
  removeEventListener('focus', readFolder)
  microphone.drop()
})
</script>

<template>
  <div class="library" :class="{ over }" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent="drop">
    <div class="ask">
      <label class="search"><Search :size="20" aria-hidden="true" /><input ref="field" v-model="query" type="search" aria-label="جست‌وجوی صدا" placeholder="باران، در زدن، crow…" @keydown.down.prevent="shown[0] && press($event, { ...shown[0], id: '' })" /></label>
      <div class="where" role="group" aria-label="کجا؟">
        <button type="button" class="choice" :aria-pressed="place === 'mine'" @click="place = 'mine'"><LibraryBig :size="18" aria-hidden="true" />کتابخانهٔ من</button>
        <button type="button" class="choice" :aria-pressed="place === 'online'" @click="place = 'online'"><Globe :size="18" aria-hidden="true" />اینترنت</button>
        <button v-if="library.wish?.kind !== 'voice'" type="button" class="choice" :aria-pressed="place === 'make'" @click="place = 'make'"><Sparkles :size="18" aria-hidden="true" />بساز</button>
      </div>
    </div>

    <aside aria-label="دسته‌ها">
      <div class="kinds" role="group" aria-label="نوع">
        <button type="button" class="choice" :aria-pressed="!kind" @click="kind = undefined">همه<small>{{ fa(library.count) }}</small></button>
        <button v-for="id in KIND_IDS" :key="id" type="button" class="choice" :aria-pressed="kind === id" @click="kind = id"><component :is="KIND_ICONS[id]" :size="18" aria-hidden="true" />{{ KINDS[id] }}<small>{{ fa(countOf(id)) }}</small></button>
        <button type="button" class="choice" :aria-pressed="favourite" @click="favourite = !favourite"><Star :size="18" aria-hidden="true" />برگزیده‌ها</button>
      </div>
      <div v-if="place === 'mine' && offered.length" class="cloud" role="group" aria-label="تگ‌ها">
        <button v-for="tag in offered" :key="tag" type="button" class="choice" :aria-pressed="tags.includes(tag)" @click="tags = tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag]">{{ tag }}</button>
      </div>
      <div class="bring">
        <label class="button"><FileUp :size="18" aria-hidden="true" />فایل صدا<input type="file" accept="audio/*" multiple @change="chooseFiles" /></label>
        <label class="button" title="برای هر صدا یک پوشه و برای هر لحن یک فایل: سارا/خوشحال.mp3"><FolderUp :size="18" aria-hidden="true" />آوردن پوشه<input type="file" webkitdirectory multiple @change="chooseFiles" /></label>
        <button v-if="settings.engineFound" type="button" title="هر صدایی در این پوشه بگذاری، خودش به کتابخانه می‌آید" @click="openFolder"><FolderOpen :size="18" aria-hidden="true" />پوشهٔ صداهای من</button>
        <button type="button" :class="{ live: listening }" @click="record"><component :is="listening ? Square : Mic" :size="18" aria-hidden="true" />{{ listening ? 'پایان ضبط' : 'ضبط' }}</button>
        <template v-if="!library.wish">
          <button type="button" class="bare" @click="backup"><Download :size="18" aria-hidden="true" />پشتیبان</button>
          <label class="button bare"><Archive :size="18" aria-hidden="true" />آوردن پشتیبان<input type="file" accept=".ghessesaz" @change="restore" /></label>
        </template>
      </div>
    </aside>

    <FoundSounds v-if="place === 'online'" class="main" :query="query" :kind="kind" />
    <MakeSound v-else-if="place === 'make'" class="main" :query="query" :kind="kind" :part="library.wish?.part" @made="made" />
    <section v-else class="main" aria-label="صداها">
      <div class="bar"><span class="quiet" role="status">{{ fa(shown.length) }} صدا</span><select v-if="!query.trim()" v-model="order" aria-label="ترتیب"><option v-for="(name, id) in ORDERS" :key="id" :value="id">{{ name }}</option></select></div>
      <ul v-if="shown.length" role="listbox" aria-label="صداها" aria-multiselectable="true">
        <li v-for="(asset, i) in shown" :id="`asset-${asset.id}`" :key="asset.id" role="option" :tabindex="picked.includes(asset.id) || (!picked.length && !i) ? 0 : -1" :aria-selected="picked.includes(asset.id)" @click="pick(asset, $event)" @dblclick="library.wish ? library.use(asset) : listen(asset)" @contextmenu="menu($event, asset)" @keydown.self="press($event, asset)">
          <PlayButton :id="asset.id" :sound="() => library.soundOf(asset)" :label="`شنیدن ${asset.name}`" tabindex="-1" />
          <div class="what"><b dir="auto">{{ asset.name }}</b><span class="quiet"><component :is="KIND_ICONS[asset.kind]" :size="14" aria-hidden="true" /> {{ KINDS[asset.kind] }}<template v-if="asset.mood">، {{ MOODS[asset.mood] }}</template><template v-if="asset.seconds">، {{ clock(asset.seconds) }}</template><i v-for="tag in asset.tags.slice(0, 4)" :key="tag">{{ tag }}</i></span></div>
          <button type="button" class="icon star" :class="{ on: asset.favourite }" :aria-pressed="asset.favourite" :aria-label="`برگزیدن ${asset.name}`" title="برگزیده" tabindex="-1" @click.stop="star(asset)"><Star :size="18" :fill="asset.favourite ? 'currentColor' : 'none'" aria-hidden="true" /></button>
          <button v-if="library.wish" type="button" class="primary" tabindex="-1" @click.stop="library.use(asset)">بگذار</button>
          <button v-else type="button" class="icon" aria-haspopup="menu" :aria-label="`کارهای ${asset.name}`" tabindex="-1" @click.stop="menu($event, asset)"><EllipsisVertical :size="18" aria-hidden="true" /></button>
        </li>
      </ul>
      <div v-else class="empty">
        <h3>{{ query.trim() ? `«${query}» در کتابخانه نیست` : 'هنوز صدایی این‌جا نیست' }}</h3>
        <p>فایل صدا را همین‌جا رها کن، یا در اینترنت بگرد.</p>
        <button type="button" class="primary" @click="place = 'online'"><Globe :size="18" aria-hidden="true" />در اینترنت بگرد</button>
      </div>
    </section>

    <div v-if="chosen.length && place === 'mine'" class="side">
      <button type="button" class="icon shut" aria-label="بستن جزئیات" @click="picked = []"><X :size="18" aria-hidden="true" /></button>
      <AssetDetails :key="picked.join()" :chosen="chosen" :known="known" />
    </div>

    <p v-if="library.busy" class="note" role="status">{{ library.busy }}…</p>
    <p v-else-if="library.notice && !library.error" class="note" role="status">{{ library.notice }} <button type="button" class="bare" @click="library.notice = ''">باشد</button></p>
    <p v-else-if="library.error" class="note warn" role="alert">{{ library.error }} <button type="button" class="bare" @click="library.error = ''">باشد</button></p>
  </div>
</template>

<style scoped>
.library { display: grid; grid-template: 'ask ask ask' auto 'aside main side' minmax(0, 1fr) / 13rem minmax(0, 1fr) auto; gap: 1rem 1.25rem; min-block-size: 0; }
.over { outline: 4px dashed var(--pumpkin); outline-offset: 0.5rem; }
.ask { grid-area: ask; display: flex; flex-wrap: wrap; gap: 0.75rem; }
.search { flex: 1 1 16rem; display: flex; align-items: center; gap: 0.6rem; padding-inline: 0.9rem; border: 1.5px solid var(--line); border-radius: 0.6rem; background: var(--field); }
.search:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
.search input { flex: 1; min-inline-size: 0; min-block-size: 2.8rem; border: 0; outline: none; background: none; font-size: 1.125rem; }
.where { display: flex; gap: 0.35rem; white-space: nowrap; }
aside { grid-area: aside; display: grid; align-content: start; gap: 1.25rem; overflow-y: auto; scrollbar-width: thin; padding: 3px; }
.kinds { display: grid; gap: 0.2rem; }
.kinds button { justify-content: start; }
.kinds button[aria-pressed='false'] { border-color: transparent; background: none; }
.kinds button[aria-pressed='false']:hover { background: var(--hover); }
.kinds small { margin-inline-start: auto; }
.cloud { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.cloud button { min-block-size: 1.9rem; padding-inline: 0.6rem; font-size: 0.8125rem; }
.bring { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.main { grid-area: main; min-inline-size: 0; overflow-y: auto; scrollbar-width: thin; padding: 3px; }
.bar { display: flex; align-items: center; justify-content: space-between; min-block-size: 2.6rem; }
li { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.5rem; border-radius: 0.6rem; cursor: default; user-select: none; content-visibility: auto; contain-intrinsic-block-size: 3.6rem; }
li:hover { background: var(--hover); }
li[aria-selected='true'] { background: var(--note); }
li:focus-visible { outline-offset: -3px; }
.what { flex: 1; min-inline-size: 0; display: grid; line-height: 1.6; }
.what b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
.what span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8125rem; }
.what svg { vertical-align: -0.15rem; }
.what i { display: inline-block; margin-inline-start: 0.5rem; padding: 0.05rem 0.45rem; border-radius: 0.35rem; background: var(--hover); font-style: normal; }
li:hover i { background: var(--surface); }
.star.on { color: var(--glow); }
.empty { display: grid; justify-items: center; gap: 0.75rem; padding: 3rem 1rem; text-align: center; }
.side { grid-area: side; position: relative; inline-size: 18rem; padding: 1rem; overflow-y: auto; border: 1px solid var(--line); border-radius: 0.75rem; scrollbar-width: thin; }
.side :deep(h3) { padding-inline-end: 2rem; }
.shut { position: absolute; inset-block-start: 0.5rem; inset-inline-end: 0.5rem; }
.note { position: sticky; inset-block-end: 0; grid-column: 1 / -1; padding: 0.5rem 1rem; border-radius: 0.6rem; background: var(--note); }
.live { background: var(--pomegranate); color: #fff; }
@media (max-width: 64rem) {
  .library { grid-template: 'ask' auto 'aside' auto 'side' auto 'main' minmax(0, 1fr) / minmax(0, 1fr); overflow-y: auto; }
  aside { gap: 0.6rem; overflow: visible; }
  .kinds { display: flex; overflow-x: auto; scrollbar-width: none; }
  .kinds button { flex: none; }
  .cloud { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .cloud button { flex: none; }
  .side { inline-size: auto; }
  .main { overflow: visible; }
}
@media (max-width: 30rem) {
  .where { flex: 1; }
  .where button { flex: auto; padding-inline: 0.5rem; }
  .where svg { display: none; }
}
@media (pointer: coarse) { .cloud button { min-block-size: 2.75rem; } }
</style>
