<script setup lang="ts">
import { EllipsisVertical, FolderOpen, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import type { Kept } from '@/application/ports'
import { confirmed } from '../ask'
import { fa } from '../digits'
import { openMenu } from '../menu/menu'
import { useKeep } from '../stores/keep'
import { useStory } from '../stores/story'

/** The folder on this computer: its switch, and what it has that this browser does not. */
const emit = defineEmits<{ desk: [] }>()
const keep = useKeep()
const story = useStory()
const offers = computed(() => keep.offers)
const nameOf = ({ title }: Kept) => title || 'قصهٔ بی‌نام'
const when = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

async function open(document: Kept) {
  await keep.open(document)
  if (!keep.problem && story.project.entries.length) emit('desk')
}
async function forGood(document: Kept) {
  if (await confirmed(`«${nameOf(document)}» برای همیشه پاک شود؟`, 'پاک کن', 'از پوشهٔ روی کامپیوتر هم می‌رود و دیگر برنمی‌گردد.')) await keep.deleteForGood(document)
}
const menu = (event: Event, document: Kept) =>
  openMenu(event, nameOf(document), [{ items: [{ name: 'باز کن', icon: FolderOpen, run: () => open(document) }, { name: 'از این فهرست بردار', icon: Trash2, bad: true, run: () => keep.hide(document) }] }])
</script>

<template>
  <section class="panel kept" aria-labelledby="kept">
    <header>
      <h2 id="kept">روی این کامپیوتر</h2>
      <label class="switch"><input v-model="keep.settings.on" type="checkbox" />یک نسخه هم روی کامپیوتر نگه دار</label>
    </header>
    <p v-if="offers" class="quiet">پوشه: <bdi dir="ltr">{{ offers.folder }}</bdi></p>
    <p v-if="keep.problem" class="warn" role="alert">{{ keep.problem }}</p>
    <p v-if="keep.note" role="status">{{ keep.note }}</p>
    <p v-if="keep.busy" role="status">{{ keep.busy }}</p>

    <template v-if="offers?.stories.length">
      <h3>داستان‌هایی که روی این کامپیوتر هست</h3>
      <ul>
        <li v-for="item in offers.stories" :key="item.id" @contextmenu="menu($event, item)">
          <button type="button" class="open" :disabled="Boolean(keep.busy)" @click="open(item)">
            <b>{{ nameOf(item) }}</b>
            <span class="quiet">{{ when.format(item.changedAt) }}<template v-if="item.newer">، تازه‌تر از آنچه این‌جاست</template><template v-else-if="item.copyOf">، نسخهٔ دیگرِ یک قصه</template></span>
          </button>
          <button type="button" class="icon" aria-haspopup="menu" :aria-label="`کارهای «${nameOf(item)}»`" @click="menu($event, item)"><EllipsisVertical :size="18" aria-hidden="true" /></button>
        </li>
      </ul>
    </template>

    <p v-if="offers?.assets.length" class="actions">
      <span>{{ fa(offers.assets.length) }} صدا و شخصیتِ کتابخانه در این مرورگر نیست.</span>
      <button type="button" :disabled="Boolean(keep.busy)" @click="keep.bring(offers.assets)">بیاور به کتابخانه</button>
    </p>

    <details v-if="offers?.removedStories.length || offers?.removedAssets.length">
      <summary>پاک‌شده‌ها</summary>
      <ul>
        <li v-for="item in offers.removedStories" :key="item.id">
          <span class="open"><b>{{ nameOf(item) }}</b><span class="quiet">{{ when.format(item.changedAt) }}</span></span>
          <button type="button" :disabled="Boolean(keep.busy)" @click="open(item)">برگردان</button>
          <button type="button" class="icon" :aria-label="`پاک کردن همیشگی «${nameOf(item)}»`" title="برای همیشه پاک کن" @click="forGood(item)"><Trash2 :size="18" aria-hidden="true" /></button>
        </li>
      </ul>
      <p v-if="offers.removedAssets.length" class="actions">
        <span>{{ fa(offers.removedAssets.length) }} صدای پاک‌شدهٔ کتابخانه</span>
        <button type="button" :disabled="Boolean(keep.busy)" @click="keep.bring(offers.removedAssets)">برگردان</button>
      </p>
    </details>
  </section>
</template>

<style scoped>
.panel { display: grid; gap: 0.5rem; padding: 1.25rem; }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 1rem; }
.switch { display: flex; align-items: center; gap: 0.5rem; min-block-size: 2.75rem; cursor: pointer; }
.switch input { inline-size: 1.2rem; block-size: 1.2rem; }
bdi { overflow-wrap: anywhere; }
li { display: flex; align-items: center; gap: 0.6rem; }
li + li { border-block-start: 1px solid var(--line); }
.open { flex: 1; min-inline-size: 0; display: grid; justify-content: stretch; justify-items: start; gap: 0; padding: 0.55rem 0.5rem; line-height: 1.7; text-align: start; }
button.open { border: 0; background: none; }
.open b { max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.0625rem; }
</style>
