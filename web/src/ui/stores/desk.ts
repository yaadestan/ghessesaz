import { defineStore } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import type { Segment } from '@/domain/production/segment'
import { plainText } from '@/domain/story/delivery'
import { isSpeech } from '@/domain/story/story'
import { timesIn } from '@/domain/text/lexicon'
import { useStory } from './story'

/** What the panel beside the script is about. */
export type Subject = { line: string } | { character: string } | 'maker' | 'sounds' | 'lines'
/** The part of the studio that a narrow screen shows. */
export type Pane = 'script' | 'cast' | 'subject' | 'timeline'
/** Words selected in a line; an empty selection is only a place. */
export interface Picked {
  line: string
  from: number
  to: number
  text: string
  /** With the mouse or a finger, not on the way through the text with the keyboard. */
  pointed?: boolean
}

/** What the user is working on. The script, the panels and the timeline all show the same choice. */
export const useDesk = defineStore('desk', () => {
  const story = useStory()
  const subject = ref<Subject>()
  const pane = ref<Pane>('script')
  /** The words the user selected in the chosen line, and the word whose pronunciation is being changed. */
  const picked = ref<Picked>()
  const spot = ref<{ word: string; nth: number }>()
  const word = computed(() => spot.value?.word ?? '')
  watch(subject, () => {
    picked.value = undefined
    spot.value = undefined
  })
  watch(() => story.project.id, () => {
    subject.value = undefined
    pane.value = 'script'
  })

  const line = computed(() => {
    const chosen = subject.value
    return typeof chosen === 'object' && 'line' in chosen ? story.project.entries.find(({ id }) => id === chosen.line) : undefined
  })
  const character = computed(() => {
    const chosen = subject.value
    return typeof chosen === 'object' && 'character' in chosen && story.characters.includes(chosen.character) ? chosen.character : undefined
  })
  /** Neighbouring lines of one speaker are spoken in one breath, so several lines can have the same segment. */
  const segmentOf = computed(() => new Map<string, Segment>(story.segments.flatMap((segment) => segment.lineIds.map((id) => [id, segment]))))
  const segment = computed(() => line.value && segmentOf.value.get(line.value.id))

  function choose(id: string | undefined, reveal = false) {
    if (id !== line.value?.id || character.value) subject.value = id === undefined ? undefined : { line: id }
    if (reveal && id) document.getElementById(`line-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  function step(by: number) {
    const { entries } = story.project
    const at = entries.findIndex(({ id }) => id === line.value?.id)
    choose(entries[Math.max(0, Math.min(entries.length - 1, at < 0 ? 0 : at + by))]?.id, true)
  }
  /** Chooses by the id of a clip on the timeline: a segment's, or that of a sound. */
  const chooseClip = (id: string) => choose(story.segments.find((s) => s.id === id)?.lineIds[0] ?? id, true)
  /** The id of the chosen line's clip on the timeline. */
  const clipId = computed(() => segment.value?.id ?? line.value?.id)

  function show(next: Exclude<Subject, { line: string }>) {
    subject.value = next
    pane.value = 'subject'
  }
  /** Opens the pronunciation of the first word from a place in the chosen line on. */
  function correct(from = picked.value?.from ?? 0) {
    const chosen = line.value
    const found = chosen && isSpeech(chosen) ? /[\p{L}\p{M}\u200c]+/u.exec(chosen.text.slice(from).replace(/\[[^\]]*\]/gu, (tag) => ' '.repeat(tag.length))) : undefined
    if (chosen && isSpeech(chosen) && found) {
      const earlier = story.project.entries.filter((entry) => isSpeech(entry) && segment.value?.lineIds.includes(entry.id)).slice(0, segment.value?.lineIds.indexOf(chosen.id))
      const until = [...earlier.map((entry) => (isSpeech(entry) ? entry.text : '')), chosen.text.slice(0, from + found.index)].join(' ')
      spot.value = { word: found[0], nth: timesIn(plainText(until), found[0]) }
    }
    void nextTick(() => document.getElementById('pronunciation')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    pane.value = 'subject'
  }
  /** The next line whose speaker is only guessed. */
  function nextGuess() {
    const guess = story.project.entries.find((entry) => isSpeech(entry) && !entry.certain)
    pane.value = 'script'
    choose(guess?.id, true)
  }

  return { subject, pane, picked, spot, word, correct, line, character, segment, segmentOf, clipId, choose, chooseClip, step, show, nextGuess }
})
