<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight } from '@lucide/vue'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { menu, type Item, type Section } from './menu'

/** The one menu of the program: everything that can be done with what was clicked, by mouse, finger or keyboard. */
const EDGE = 8 // pixels
const box = useTemplateRef<HTMLElement>('box')
const inner = shallowRef<{ title: string; sections: Section[]; opener: string }>()
const place = ref({ left: '0', top: '0' })
const sections = computed(() => inner.value?.sections ?? menu.value?.sections ?? [])

const buttons = () => [...(box.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
async function settle(focus?: string) {
  await nextTick()
  const { offsetWidth, offsetHeight } = box.value!
  const { x, y } = menu.value!
  place.value = {
    left: `${Math.max(EDGE, Math.min(innerWidth - offsetWidth - EDGE, x - offsetWidth))}px`,
    top: `${Math.max(EDGE, Math.min(innerHeight - offsetHeight - EDGE, y))}px`,
  }
  const all = buttons()
  ;(all.find((button) => button.dataset.name === focus) ?? all[inner.value ? 1 : 0])?.focus({ preventScroll: true })
}
watch(menu, async (wanted) => {
  inner.value = undefined
  await nextTick()
  if (!wanted) return
  box.value!.showPopover()
  await settle()
})

function closed(event: ToggleEvent) {
  if (event.newState === 'open') return
  const from = menu.value?.from
  menu.value = undefined
  // An action may already have moved the keyboard elsewhere.
  if (from instanceof HTMLElement && (document.activeElement === document.body || box.value?.contains(document.activeElement))) from.focus({ preventScroll: true })
}
function choose(item: Item) {
  if (item.sections) {
    inner.value = { title: item.name, sections: item.sections(), opener: item.name }
    return settle()
  }
  box.value!.hidePopover()
  item.run?.()
}
function back() {
  const opener = inner.value?.opener
  inner.value = undefined
  return settle(opener)
}

function press(event: KeyboardEvent) {
  const all = buttons()
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  const row = (document.activeElement as HTMLElement | null)?.closest('.row')
  const go = (to: number) => all[(to + all.length) % all.length]?.focus()
  const acts: Record<string, () => unknown> = {
    ArrowDown: () => go(row ? all.findLastIndex((button) => row.contains(button)) + 1 : at + 1),
    ArrowUp: () => go(row ? all.findIndex((button) => row.contains(button)) - 1 : at - 1),
    Home: () => go(0),
    End: () => go(-1),
    // Right to left: what opens is to the left.
    ArrowLeft: () => (row ? go(at + 1) : all[at]?.dataset.opens && all[at].click()),
    ArrowRight: () => (row ? go(at - 1) : inner.value && back()),
    Tab: () => box.value!.hidePopover(),
  }
  event.stopPropagation()
  if (!acts[event.key]) return
  event.preventDefault()
  acts[event.key]!()
}
</script>

<template>
  <div ref="box" popover class="context" role="menu" :aria-label="inner?.title ?? menu?.title" :style="place" @toggle="closed" @keydown="press" @contextmenu.prevent>
    <button v-if="inner" type="button" role="menuitem" class="back" @click="back"><ChevronRight :size="18" aria-hidden="true" />{{ inner.title }}</button>
    <p v-else-if="menu" class="title">{{ menu.title }}</p>
    <div v-for="(section, i) in sections" :key="`${inner?.title}${i}`" role="group" :aria-label="section.title" :class="{ row: section.row }">
      <p v-if="section.title" class="quiet">{{ section.title }}</p>
      <button v-for="item in section.items" :key="item.name" type="button" :role="item.checked === undefined ? 'menuitem' : 'menuitemradio'" :aria-checked="item.checked" :aria-haspopup="item.sections ? 'menu' : undefined"
        :aria-label="section.row ? item.name : undefined" :title="section.row ? item.name : undefined" :data-name="item.name" :data-opens="item.sections ? 1 : undefined" :disabled="item.disabled" :class="{ warn: item.bad }" @click="choose(item)">
        <component :is="item.icon" v-if="item.icon" :size="18" aria-hidden="true" /><span v-else-if="!section.row" class="blank" />
        <template v-if="!section.row">
          <span class="name">{{ item.name }}</span>
          <kbd v-if="item.keys" dir="ltr">{{ item.keys }}</kbd>
          <Check v-if="item.checked" :size="18" aria-hidden="true" />
          <ChevronLeft v-if="item.sections" :size="18" aria-hidden="true" />
        </template>
      </button>
    </div>
  </div>
</template>

<style scoped>
.context { position: fixed; inset: auto; margin: 0; padding: 0.35rem; inline-size: max-content; min-inline-size: 15rem; max-inline-size: min(21rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 1rem); overflow-y: auto; box-shadow: 0 0.4rem 0 var(--shade); scrollbar-width: thin; }
.context:popover-open { animation: open 0.12s ease-out; }
@keyframes open { from { opacity: 0; translate: 0 -0.3rem; } }
.title { padding: 0.15rem 0.6rem 0.25rem; overflow: hidden; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
[role='group'] { display: grid; }
[role='group'] + [role='group'] { margin-block-start: 0.3rem; padding-block-start: 0.3rem; border-block-start: 1px solid var(--line); }
.quiet { padding: 0.1rem 0.6rem; font-size: 0.8125rem; }
button { justify-content: start; gap: 0.6rem; min-block-size: 2.1rem; padding: 0.1rem 0.6rem; border: 0; background: none; text-align: start; }
button:focus-visible { outline: none; background: var(--hover); box-shadow: inset 0 0 0 2px var(--accent); }
.name { flex: 1; min-inline-size: 0; }
.blank { inline-size: 18px; }
.back { inline-size: 100%; margin-block-end: 0.3rem; font-weight: 800; }
kbd { font-size: 0.75rem; }
.row { grid-auto-flow: column; grid-auto-columns: 1fr; }
.row .quiet { grid-column: 1 / -1; grid-row: 1; }
.row button { justify-content: center; padding: 0; min-inline-size: 2.1rem; }
.row [aria-checked='true'] { background: var(--saffron); color: var(--ink); }
@media (pointer: coarse) { button { min-block-size: 2.75rem; } kbd { display: none; } }
</style>
