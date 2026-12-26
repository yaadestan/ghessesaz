<script setup lang="ts">
import { Check, Search } from '@lucide/vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { isSpeech, type Entry } from '@/domain/story/story'
import { inkOf } from '../colours'
import type { Item } from '../menu/menu'
import { useDesk } from '../stores/desk'
import { useStory } from '../stores/story'
import { useCommands, type Ways } from './commands'

/** One field that finds every line and everything the program can do. */
const props = defineProps<{ ways: Ways }>()
const story = useStory()
const desk = useDesk()
const find = useCommands(props.ways)
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const field = useTemplateRef<HTMLInputElement>('field')
const open = ref(false)
const query = ref('')
const at = ref(0)
const found = computed(() => (open.value ? find(query.value) : { lines: [], acts: [] }))
/** In the order in which they are shown. */
const all = computed<(() => unknown)[]>(() => [...found.value.lines.map((line) => () => show(line)), ...found.value.acts.map((act) => () => act.run?.())])
watch(query, () => (at.value = 0))

function show(line: Entry) {
  desk.pane = 'script'
  desk.choose(line.id, true)
}
async function choose(index: number) {
  const run = all.value[index]
  if (!run) return
  dialog.value?.close()
  await nextTick()
  run()
}
async function go(by: number) {
  at.value = (at.value + by + all.value.length) % Math.max(1, all.value.length)
  await nextTick()
  dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}
const idOf = (index: number) => `found-${index}`
const nameOf = (item: Item) => item.name
defineExpose({
  async show() {
    query.value = ''
    at.value = 0
    open.value = true
    await nextTick()
    dialog.value?.showModal()
    field.value?.focus()
  },
})
</script>

<template>
  <dialog ref="dialog" aria-label="جست‌وجو" @close="open = false" @click.self="dialog?.close()">
    <template v-if="open">
      <label class="field"><Search :size="22" aria-hidden="true" />
        <input ref="field" :value="query" type="text" role="combobox" aria-expanded="true" aria-controls="found" :aria-activedescendant="all.length ? idOf(at) : undefined" aria-label="دنبال چه می‌گردی؟" placeholder="یک جمله، یک نقش یا کاری که می‌خواهی بکنی" autocomplete="off"
          @input="query = ($event.target as HTMLInputElement).value" @keydown.down.prevent="go(1)" @keydown.up.prevent="go(-1)" @keydown.enter.prevent="choose(at)" />
      </label>
      <div id="found" role="listbox" aria-label="پیداشده‌ها">
        <div v-if="found.lines.length" role="group" aria-label="در قصه">
          <p class="quiet">در قصه</p>
          <button v-for="(line, i) in found.lines" :id="idOf(i)" :key="line.id" type="button" role="option" tabindex="-1" :aria-selected="at === i" :style="{ '--voice': isSpeech(line) ? inkOf(line.speaker, story.characters) : undefined }" @pointermove="at = i" @click="choose(i)">
            <b v-if="isSpeech(line)" class="voice">{{ line.speaker }}</b><span>{{ isSpeech(line) ? line.text : 'label' in line ? line.label : '' }}</span>
          </button>
        </div>
        <div v-if="found.acts.length" role="group" aria-label="کارها">
          <p class="quiet">کارها</p>
          <button v-for="(act, i) in found.acts" :id="idOf(found.lines.length + i)" :key="`${i}${nameOf(act)}`" type="button" role="option" tabindex="-1" :aria-selected="at === found.lines.length + i" @pointermove="at = found.lines.length + i" @click="choose(found.lines.length + i)">
            <component :is="act.icon" v-if="act.icon" :size="18" aria-hidden="true" /><span>{{ act.name }}</span><Check v-if="act.checked" :size="18" aria-label="انتخاب شده" /><kbd v-if="act.keys" dir="ltr">{{ act.keys }}</kbd>
          </button>
        </div>
        <p v-if="!all.length" class="none">چیزی پیدا نشد. کوتاه‌تر بنویس، مثلاً «مکث» یا «سرعت».</p>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(42rem, calc(100vw - 1.5rem)); max-block-size: min(36rem, calc(100dvh - 3rem)); margin-block-start: min(12vh, 6rem); padding: 0; overflow: hidden; }
dialog[open] { display: flex; flex-direction: column; }
.field { display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 1rem; border-block-end: 1px solid var(--line); }
input { flex: 1; min-inline-size: 0; border: 0; background: none; font-size: 1.125rem; }
input:focus-visible { outline: none; }
#found { overflow-y: auto; padding: 0.5rem; scrollbar-width: thin; }
[role='group'] { display: grid; }
[role='group'] > p { padding: 0.35rem 0.75rem; font-size: 0.875rem; }
button { justify-content: start; gap: 0.7rem; min-inline-size: 0; min-block-size: 2.6rem; padding: 0.2rem 0.75rem; border: 0; border-radius: 0.5rem; background: none; text-align: start; }
button span { flex: 1; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button svg, b { flex: none; }
[aria-selected='true'] { background: var(--note); color: var(--text); }
.none { padding: 1.5rem; text-align: center; }
</style>
