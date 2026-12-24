<script setup lang="ts">
import { EllipsisVertical, Sparkles, Split, SpellCheck, Timer, UserRoundPen, Volume2 } from '@lucide/vue'
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import { isSpeech, type Speech } from '@/domain/story/story'
import { fa } from '../digits'
import { openMenu } from '../menu/menu'
import { MOOD_ICONS } from '../moodIcons'
import { useDesk } from '../stores/desk'
import { useImprove } from '../stores/improve'
import { useProduction } from '../stores/production'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'
import { useMenus } from './useMenus'

/** Floats over the selected words with what is most often done to them, or over a place between two words. The rest is behind its last button and the right click. */
const GAP = 10 // pixels
const story = useStory()
const desk = useDesk()
const production = useProduction()
const pronunciation = usePronunciation()
const menus = useMenus()
const improve = useImprove()
const bar = useTemplateRef<HTMLElement>('bar')
const place = ref({ left: '0', top: '0' })
const shown = ref(false)

const line = () => (desk.line && isSpeech(desk.line) ? desk.line : undefined)
async function settle() {
  const selection = getSelection()
  const [now, picked] = [line(), desk.picked]
  const between = Boolean(now && picked?.pointed && now.text.slice(0, picked.from).trim() && now.text.slice(picked.from).trim())
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined
  const script = (range?.startContainer instanceof Element ? range.startContainer : range?.startContainer.parentElement)?.closest('.scroll')
  const words = range?.getBoundingClientRect()
  const page = script?.getBoundingClientRect()
  // Words that were scrolled out of the script have no bar; a mere place has one only while one works in the script.
  const visible = Boolean(words && page && words.bottom > page.top && words.top < page.bottom)
  shown.value = Boolean(now && picked && visible && (picked.text ? !selection!.isCollapsed : between && script!.contains(document.activeElement)))
  if (!shown.value || !words) return
  await nextTick()
  if (!bar.value) return
  const { offsetWidth, offsetHeight } = bar.value
  const above = words.top - offsetHeight - GAP
  place.value = {
    left: `${Math.max(8, Math.min(innerWidth - offsetWidth - 8, words.left + (words.width - offsetWidth) / 2))}px`,
    top: `${above > 60 ? above : words.bottom + GAP}px`,
  }
}
watch(() => desk.picked, settle)
onMounted(() => {
  addEventListener('scroll', settle, true)
  addEventListener('resize', settle)
  addEventListener('focusin', settle)
  document.addEventListener('selectionchange', settle)
})
onBeforeUnmount(() => {
  removeEventListener('scroll', settle, true)
  removeEventListener('resize', settle)
  removeEventListener('focusin', settle)
  document.removeEventListener('selectionchange', settle)
})
/** The words, with the line as it is now. */
function withWords(act: (line: Speech, picked: NonNullable<typeof desk.picked>) => unknown) {
  const [now, picked] = [line(), desk.picked]
  if (now && picked) act(now, picked)
}
</script>

<template>
  <div v-if="shown" ref="bar" class="bar booth" role="toolbar" aria-label="کلمه‌های انتخاب‌شده" :style="place" @pointerdown.prevent>
    <template v-if="!desk.picked?.text">
      <button type="button" @click="withWords((now, { from }) => menus.pauseAt(now, from))"><Timer :size="18" aria-hidden="true" />مکث این‌جا</button>
      <button type="button" @click="withWords((now, { from }) => story.split(now.id, from))"><Split :size="18" aria-hidden="true" />دو جمله شود</button>
    </template>
    <template v-else>
    <button v-if="!production.paid" type="button" :disabled="Boolean(pronunciation.hearing)" @click="withWords(menus.hear)"><Volume2 :size="18" aria-hidden="true" />{{ pronunciation.hearing ? 'صبر کن…' : 'بشنو' }}</button>
    <button type="button" title="Ctrl + K" @click="desk.correct(desk.picked!.from)"><SpellCheck :size="18" aria-hidden="true" />تلفظ و کشش</button>
    <button v-for="{ cost } in desk.segment ? improve.priced([desk.segment]) : []" :key="cost" type="button" title="همین جمله را ElevenLabs بازی کند" @click="improve.show([desk.segment!])"><Sparkles :size="18" aria-hidden="true" />ElevenLabs ({{ fa(cost) }})</button>
    <i />
    <button v-for="mood in MOOD_IDS" :key="mood" type="button" class="icon" :aria-label="`این بخش ${MOODS[mood]}`" :title="MOODS[mood]" @click="withWords((now, { from, to }) => story.carve(now.id, from, to, { mood }))"><component :is="MOOD_ICONS[mood]" :size="19" aria-hidden="true" /></button>
    <i />
    <button type="button" class="icon" aria-label="مکث بعد از این" title="مکث بعد از این" @click="withWords((now, { to }) => menus.pauseAt(now, to))"><Timer :size="18" aria-hidden="true" /></button>
    </template>
    <button type="button" class="icon" aria-label="گویندهٔ این بخش و کارهای دیگر" title="گوینده، برش و کارهای دیگر" @click="withWords((now, picked) => openMenu($event, 'کلمه‌های انتخاب‌شده', menus.lineMenu(now, picked)))"><UserRoundPen :size="18" aria-hidden="true" /><EllipsisVertical :size="16" aria-hidden="true" /></button>
  </div>
</template>

<style scoped>
.bar { position: fixed; z-index: 20; display: flex; flex-wrap: wrap; align-items: center; max-inline-size: calc(100vw - 1rem); padding: 0.25rem; border-radius: 0.7rem; box-shadow: 0 0.3rem 0 var(--shade); animation: rise 0.12s ease-out; }
@keyframes rise { from { opacity: 0; translate: 0 0.3rem; } }
button { min-block-size: 2.1rem; padding-inline: 0.6rem; border: 0; background: none; }
.icon { inline-size: 2.2rem; padding: 0; gap: 0; }
i { inline-size: 1px; block-size: 1.4rem; margin-inline: 0.25rem; background: var(--line); }
@media (pointer: coarse) { button { min-block-size: 2.75rem; } .icon { inline-size: 2.6rem; } }
</style>
