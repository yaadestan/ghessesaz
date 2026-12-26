<script setup lang="ts">
import { UserRoundCheck, UserRoundPlus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { Actor } from '@/domain/library/actor'
import { cardLine } from '@/domain/library/voiceCard'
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
const titleOf = ({ name, clips, at, card }: Actor) =>
  `${[name, card && cardLine(card)].filter(Boolean).join('، ')} (${fa(clips.length)} لحن${troupe.actors.filter((other) => other.name === name).length > 1 ? `، ${new Date(at).toLocaleString('fa-IR', { month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric' })}` : ''})`

/** Those that suit the character come first, then women and men apart. */
const groups = computed(() => {
  const suited = troupe.suitableFor(character)
  const rest = Map.groupBy(troupe.actors.filter((actor) => !suited.includes(actor)), ({ card }) => card?.gender)
  return [
    { title: 'مناسب این نقش', actors: suited },
    { title: 'زن', actors: rest.get('woman') ?? [] },
    { title: 'مرد', actors: rest.get('man') ?? [] },
    { title: 'دیگر', actors: rest.get(undefined) ?? [] },
  ].filter(({ actors }) => actors.length)
})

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
    <label v-if="troupe.actors.length"><UserRoundCheck :size="18" aria-hidden="true" />از شخصیت‌های من<select :aria-label="`صدای ${character} از شخصیت‌های من`" @change="bring"><option value="">انتخاب کن…</option><optgroup v-for="group in groups" :key="group.title" :label="group.title"><option v-for="actor in group.actors" :key="actor.id" :value="actor.id" :title="actor.card?.about">{{ titleOf(actor) }}</option></optgroup></select></label>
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
