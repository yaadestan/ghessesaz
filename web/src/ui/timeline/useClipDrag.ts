import { shallowRef } from 'vue'
import { RATE, seconds } from '@/domain/audio/signal'
import { moved } from '@/domain/production/overlap'
import { SHORTEST } from '@/domain/production/timeline'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import type { edgeScroll } from './edgeScroll'

/** The clip itself, its two ends, and how it comes and goes. */
export type Part = 'whole' | 'start' | 'end' | 'comes' | 'goes'
interface Drag {
  part: Part
  /** Where it was taken, in pixels from the start of the story, however the view is scrolled. */
  x: number
  y: number
  clip: number
  /** Seconds. */
  by: number
  moved: boolean
}
const STARTS = 4 // pixels
const NEAR = 9 // pixels in which something is drawn to the needle

/** Dragging clips. Moving one changes the silence before it, and everything after it moves along; dragged further to the start than right after the one before, it goes over that. */
export function useClipDrag(view: { pixels(): number; snaps(): boolean; scrolled(): number; edge: ReturnType<typeof edgeScroll> }) {
  const story = useStory()
  const sound = useSound()
  const studio = useStudio()
  const drag = shallowRef<Drag>()
  const editOf = (id: string) => story.project.edits[id] ?? {}

  function grab(event: PointerEvent, clip: number, part: Part = 'whole') {
    if ((event.pointerType === 'touch' && part === 'whole') || event.button) return // a finger scrolls; the strip above has the same settings
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    drag.value = { part, x: event.clientX + view.scrolled(), y: event.clientY, clip, by: 0, moved: false }
  }
  function move(event: PointerEvent) {
    const { clientX, clientY, altKey } = event
    const held = drag.value
    const x = clientX + view.scrolled()
    if (!held || (!held.moved && Math.hypot(x - held.x, clientY - held.y) < STARTS)) return
    view.edge.hold(clientX, () => move(event))
    const clip = sound.clips[held.clip]!
    const edit = editOf(clip.id)
    const snaps = view.snaps() !== altKey
    const wanted = (x - held.x) / view.pixels()
    const [from, length] = [sound.startOf(clip), seconds(clip.sound)]
    /** To the needle when an edge comes near it, else to a round number. */
    const drawn = (by: number, edges: readonly number[], round: number) => {
      const near = snaps ? edges.map((edge) => sound.at - edge).find((needed) => Math.abs(needed - by) * view.pixels() < NEAR) : undefined
      return near ?? Math.round(by / (snaps ? round : 0.01)) * (snaps ? round : 0.01)
    }
    const [cutStart, cutEnd] = edit.cut ?? [0, 0]
    const [comes, goes] = edit.fade ?? [0, 0]
    const most = length - SHORTEST
    const previous = sound.clips[held.clip - 1]
    // Over the one before it at most to where that begins.
    const earliest = clip.onto !== undefined && previous ? (previous.start - clip.start) / RATE : -clip.gap
    const by = {
      whole: () => Math.max(Math.min(0, earliest), drawn(wanted, [from, from + length], 0.05)),
      start: () => Math.max(-cutStart, Math.min(most, drawn(wanted, [from], 0.01))),
      end: () => Math.max(-most, Math.min(cutEnd, drawn(wanted, [from + length], 0.01))),
      comes: () => Math.max(-comes, Math.min(length - goes - comes, wanted)),
      goes: () => Math.max(-goes, Math.min(length - comes - goes, -wanted)),
    }[held.part]()
    drag.value = { ...held, by, moved: true }
  }
  function drop() {
    view.edge.release()
    const held = drag.value
    drag.value = undefined
    if (!held?.moved || !held.by) return
    const clip = sound.clips[held.clip]!
    const { id } = clip
    if (held.part === 'whole') return void studio.place(clip, moved(clip, held.by))
    const { cut: [start, end] = [0, 0], fade: [comes, goes] = [0, 0] } = editOf(id)
    void studio.edit(id, {
      start: { cut: [start + held.by, end] as const },
      end: { cut: [start, end - held.by] as const },
      comes: { fade: [comes + held.by, goes] as const },
      goes: { fade: [comes, goes + held.by] as const },
    }[held.part])
  }
  function cancel() {
    view.edge.release()
    drag.value = undefined
  }
  const by = (i: number, part: Part) => (drag.value?.clip === i && drag.value.part === part ? drag.value.by : 0)
  /** How far a clip is moved, and how much longer it is, while something is dragged. */
  function shift(i: number) {
    const held = drag.value
    if (!held || i < held.clip) return 0
    if (held.part === 'whole') return held.by
    return i === held.clip ? 0 : by(held.clip, 'end') - by(held.clip, 'start')
  }
  return { drag, grab, move, drop, cancel, by, shift, growth: (i: number) => by(i, 'end') - by(i, 'start') }
}
