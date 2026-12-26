<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { markWords } from './markWords'

/** Text that is written where it stands. Words with a pronunciation of their own are underlined. */
const props = defineProps<{ text: string; label: string; placeholder?: string; known: ReadonlySet<string> }>()
const emit = defineEmits<{ commit: [text: string]; enter: [at: number]; pick: [part: { from: number; to: number; text: string }, pointed: boolean] }>()
const box = useTemplateRef<HTMLElement>('box')

/** Without `plaintext-only` (older Firefox), pasted text could bring its looks along; `paste` takes only its words. */
const MODE = (() => {
  const probe = document.createElement('p')
  probe.setAttribute('contenteditable', 'plaintext-only')
  return probe.isContentEditable || probe.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'
})()
const paste = (event: ClipboardEvent) => document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') ?? '').replace(/\s+/gu, ' '))

const tidy = (text: string) => text.replace(/\s+/gu, ' ')
const value = () => tidy(box.value!.textContent ?? '').trim()

let unmark = () => {}
function mark() {
  unmark()
  unmark = markWords(box.value!, props.known)
}
function show() {
  if (box.value!.textContent !== props.text) box.value!.textContent = props.text
  mark()
}
onMounted(show)
onBeforeUnmount(() => {
  unmark()
  // The browser's back button takes the page away before the field is left: what was written is kept.
  if (document.activeElement === box.value && value() !== props.text) emit('commit', value())
})
watch(() => [props.text, props.known], show, { flush: 'post' })

function commit() {
  if (!box.value) return // it is being taken away, and has said all
  const text = value()
  if (text !== props.text) emit('commit', text)
  else show()
}
/** What is selected, by its place in the tidied text. */
function selected() {
  const selection = getSelection()
  if (!selection?.rangeCount || !box.value!.contains(selection.anchorNode)) return undefined
  const range = selection.getRangeAt(0)
  const before = range.cloneRange()
  before.selectNodeContents(box.value!)
  before.setEnd(range.startContainer, range.startOffset)
  const from = tidy(before.toString()).trimStart().length
  return { from, to: from + tidy(range.toString()).length, text: tidy(range.toString()).trim() }
}
const pick = (event: Event) => emit('pick', selected() ?? { from: 0, to: 0, text: '' }, event.type === 'pointerup')
function enter() {
  const at = selected()?.from ?? props.text.length
  commit()
  emit('enter', at)
}
defineExpose({ commit, selected, focus: () => box.value?.focus() })
</script>

<template>
  <p ref="box" role="textbox" aria-multiline="false" :aria-label="label" :data-placeholder="placeholder" :contenteditable="MODE as 'true'" spellcheck="false" tabindex="0"
    @blur="commit" @input="mark" @paste.prevent="paste" @keydown.enter.prevent.exact="enter" @keydown.esc="box?.blur()" @pointerup="pick" @keyup="pick" />
</template>

<style scoped>
p { min-block-size: 2em; cursor: text; white-space: pre-wrap; overflow-wrap: anywhere; }
p:focus-visible { outline: none; }
p:empty::before { content: attr(data-placeholder); color: var(--quiet); }
p::selection { background: var(--saffron); color: var(--ink); }
</style>
