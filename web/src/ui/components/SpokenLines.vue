<script setup lang="ts">
import { Hammer, LocateFixed, MessageCircle } from '@lucide/vue'
import { computed, ref } from 'vue'
import { actingCost } from '@/application/castVoices'
import type { Segment } from '@/domain/production/segment'
import { isSound } from '@/domain/production/take'
import { MOODS } from '@/domain/story/mood'
import { inkOf } from '../colours'
import { fa } from '../digits'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useStory } from '../stores/story'
import MakeRow from './MakeRow.vue'
import MakingStatus from './MakingStatus.vue'

/** Everything that is said in the story, or what one character says, in one list: hear it, make it, or go to its place. */
const { character = '', inStudio = false } = defineProps<{ character?: string; inStudio?: boolean }>()
const story = useStory()
const production = useProduction()
const desk = useDesk()

const picked = ref('')
const speaker = computed(() => character || (story.characters.includes(picked.value) ? picked.value : ''))
const of = (name: string) => story.segments.filter((segment) => !name || segment.speaker === name)
const isMade = ({ id }: Segment) => story.chosen.has(id)
const speakers = computed(() => ['', ...story.characters].map((name) => ({ name, made: of(name).filter(isMade).length, all: of(name).length })))
const voiceless = (name: string) => !production.paid && story.silentCharacters.includes(name)
const keyless = computed(() => production.paid && Boolean(production.missing))
const rows = computed(() =>
  of(speaker.value).map((segment) => {
    const take = story.chosen.get(segment.id)
    return {
      segment,
      note: [character ? '' : segment.speaker, MOODS[segment.mood], take && !isSound(take) ? 'گوش بده؛ شاید درست نگفته باشد' : ''].filter(Boolean).join('، '),
      sound: take && { id: `${segment.id}#${take.seed}`, audio: () => story.heard(segment.id, take) },
      state: production.working === segment.id ? ('working' as const) : production.waiting.has(segment.id) ? ('waiting' as const) : undefined,
      why: keyless.value ? production.missing : voiceless(segment.speaker) ? `${segment.speaker} هنوز صدا ندارد` : '',
    }
  }),
)
/** What this one still has to say, when nothing keeps it from being made. */
const leftOf = (name: string) => (keyless.value ? [] : production.remaining.filter((segment) => (!name || segment.speaker === name) && !voiceless(segment.speaker) && production.working !== segment.id && !production.waiting.has(segment.id)))
const left = computed(() => leftOf(speaker.value))
function makeRest() {
  const name = speaker.value
  void production.makeSome(() => leftOf(name))
}
</script>

<template>
  <div class="lines">
    <div v-if="!character && story.characters.length > 1" class="speakers" role="group" aria-label="حرف‌های چه کسی؟">
      <button v-for="{ name, made, all } in speakers" :key="name" type="button" :aria-pressed="speaker === name" @click="picked = name">{{ name || 'همه' }} <span>{{ fa(made) }} از {{ fa(all) }}</span></button>
    </div>
    <MakingStatus v-if="inStudio" />
    <button v-if="left.length && (speaker || inStudio)" type="button" class="rest" @click="makeRest"><Hammer :size="18" aria-hidden="true" />{{ fa(left.length) }} حرف ماندهٔ {{ speaker || 'قصه' }} را بساز</button>
    <ul :class="{ boxed: !inStudio }" :tabindex="inStudio ? undefined : 0" aria-label="حرف‌ها">
      <MakeRow v-for="{ segment, note, sound, state, why } in rows" :key="segment.id" :name="segment.text" :note="note" :icon="MessageCircle" :sound="sound" :state="state" makes :disabled="Boolean(why)" :why="why || (production.paid ? `حدود ${fa(actingCost([segment]))} کاراکتر از اعتبارت` : undefined)" :style="{ '--voice': inkOf(segment.speaker, story.characters) }" @make="sound ? production.again(segment) : production.makeOne(segment)">
        <button v-if="inStudio" type="button" class="icon" aria-label="جایش را نشان بده" title="جایش را نشان بده" @click="desk.choose(segment.lineIds[0], true)"><LocateFixed :size="18" aria-hidden="true" /></button>
      </MakeRow>
    </ul>
  </div>
</template>

<style scoped>
.lines { display: grid; gap: 0.9rem; min-inline-size: 0; }
.speakers { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.speakers button { min-block-size: 2.25rem; padding-inline: 0.7rem; font-size: 0.875rem; }
.speakers span { opacity: 0.75; font-weight: 400; }
.speakers [aria-pressed='true'] { outline: 2px solid var(--accent); }
.rest { justify-self: start; }
.boxed { max-block-size: 26rem; overflow-y: auto; padding-inline: 0.5rem; border: 1px solid var(--line); border-radius: 0.6rem; scrollbar-width: thin; }
.icon { flex: none; inline-size: 2.1rem; }
</style>
