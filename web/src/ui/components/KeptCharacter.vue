<script setup lang="ts">
import { UserRoundCheck, UserRoundPlus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { Actor } from '@/domain/library/actor'
import { askText } from '../ask'
import { fa } from '../digits'
import { useTroupe } from '../stores/troupe'

/** Keeps a character with all its moods for the next stories, or brings one from an earlier story. */
const { character } = defineProps<{ character: string }>()
const troupe = useTroupe()

const said = ref('')
watch(() => character, () => ((said.value = ''), troupe.secure(character)), { immediate: true })
const clips = computed(() => troupe.worth(character).length)
/** Two voices can have the same name; then the day tells them apart. */
const titleOf = ({ name, clips, at }: Actor) =>
  `${name} (${fa(clips.length)} لحن${troupe.actors.filter((other) => other.name === name).length > 1 ? `، ${new Date(at).toLocaleString('fa-IR', { month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric' })}` : ''})`

async function keep() {
  const count = clips.value
  const name = await askText('این شخصیت با چه نامی بماند؟', 'نگه دار', character)
  if (!name) return
  await troupe.keep(character, name)
  said.value = troupe.error ? '' : `«${name}» با ${fa(count)} لحن در شخصیت‌های توست.`
}
async function bring(event: Event) {
  const select = event.target as HTMLSelectElement
  const actor = troupe.actors.find(({ id }) => id === select.value)
  select.value = ''
  said.value = ''
  if (actor) await troupe.cast(character, actor)
}
</script>

<template>
  <div class="kept">
    <label v-if="troupe.actors.length"><UserRoundCheck :size="18" aria-hidden="true" />از شخصیت‌های من<select :aria-label="`صدای ${character} از شخصیت‌های من`" @change="bring"><option value="">انتخاب کن…</option><option v-for="actor in troupe.actors" :key="actor.id" :value="actor.id">{{ titleOf(actor) }}</option></select></label>
    <button v-if="clips" type="button" @click="keep"><UserRoundPlus :size="18" aria-hidden="true" />برای قصه‌های بعد نگه دار</button>
    <p v-if="said" class="fine" role="status">{{ said }}</p>
    <p v-if="troupe.error" class="warn" role="alert">{{ troupe.error }}</p>
  </div>
</template>

<style scoped>
.kept { display: grid; justify-items: start; gap: 0.6rem; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-inline-size: 0; }
select { max-inline-size: 100%; }
.fine { color: var(--good); }
</style>
