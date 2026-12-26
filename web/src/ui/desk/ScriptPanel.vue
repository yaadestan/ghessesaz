<script setup lang="ts">
import { FileText, Plus } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { Entry } from '@/domain/story/story'
import { openMenu } from '../menu/menu'
import { useProduction } from '../stores/production'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'
import NextStep from './NextStep.vue'
import ScriptLine from './ScriptLine.vue'
import SelectionBar from './SelectionBar.vue'
import { useMenus } from './useMenus'

/** The script: the lit sheet of paper that all work starts from. Lines are dragged by the handle at their side. */
const emit = defineEmits<{ source: [] }>()
const story = useStory()
const production = useProduction()
const pronunciation = usePronunciation()
const menus = useMenus()
/** Words that are said in a way of their own. */
const known = computed(() => new Set(pronunciation.words[production.paid ? 'elevenlabs' : 'pokka'].map(({ word }) => word)))

const held = ref<string>()
const over = ref<string>()
function grab(event: DragEvent, entry: Entry) {
  held.value = entry.id
  event.dataTransfer!.effectAllowed = 'move'
  event.dataTransfer!.setDragImage(event.currentTarget as Element, 0, 0)
}
function drop() {
  if (held.value) void story.moveEntry(held.value, over.value)
  held.value = over.value = undefined
}
</script>

<template>
  <section aria-label="فیلم‌نامه">
    <NextStep />
    <div class="scroll">
      <div class="paper">
        <header>
          <h1>{{ story.project.title }}</h1>
          <button type="button" class="bare quiet" title="دیدن و ویرایش متن اصلی قصه" @click="emit('source')"><FileText :size="18" aria-hidden="true" />متن خام</button>
        </header>
        <button type="button" class="bare quiet" aria-haspopup="menu" @click="openMenu($event, 'در آغاز قصه بگذار', menus.startMenu())"><Plus :size="18" aria-hidden="true" />در آغاز قصه…</button>
        <ol @dragend="held = over = undefined" @drop.prevent="drop" @dragover.prevent>
          <ScriptLine v-for="entry in story.project.entries" :key="entry.id" :entry="entry" :known="known" :class="{ held: held === entry.id, over: held && over === entry.id }" @dragstart="grab($event, entry)" @dragenter="over = entry.id" />
        </ol>
        <button type="button" class="bare quiet" @dragenter="over = undefined" @dragover.prevent @drop.prevent="drop" @click="menus.add(story.project.entries.at(-1)?.id, 'speech')"><Plus :size="18" aria-hidden="true" />جملهٔ بعد</button>
      </div>
    </div>
    <SelectionBar />
  </section>
</template>

<style scoped>
section { display: grid; grid-template-rows: auto minmax(0, 1fr); min-block-size: 0; min-inline-size: 0; background: var(--ground); }
.scroll { overflow-y: auto; padding: clamp(0.5rem, 1.5vw, 1.25rem); scrollbar-width: thin; }
.paper { max-inline-size: 54rem; margin-inline: auto; padding: clamp(0.5rem, 2vw, 1.5rem); border-radius: 0.25rem; background: var(--surface); }
header button { flex: none; white-space: nowrap; }
header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-inline: 0.75rem; }
h1 { font-size: clamp(1.5rem, 2.4vw, 2.1rem); }
.held { opacity: 0.4; }
.over { box-shadow: inset 0 3px 0 var(--pumpkin); }
</style>
