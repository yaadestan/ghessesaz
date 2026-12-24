import { computed } from 'vue'
import { curveOf, speedEdit, turnedRound, withMovedPoint, withNoise, withPoint, withRaised, withShape, withShortSilences, withSilence, withoutPoint } from '@/application/editSound'
import { editedSound } from '@/application/project'
import type { CurvePoint } from '@/domain/audio/curve'
import { REACH } from '@/domain/audio/curve'
import { seconds } from '@/domain/audio/signal'
import type { Effects } from '@/domain/production/effects'
import { SPEEDS } from '@/domain/production/shaping'
import { SHORTEST, type Edit } from '@/domain/production/timeline'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'

export const GAIN = { least: -12, most: 12 } // dB
const PAUSE = 0.5 // seconds of a new silence inside a sound
const REST = 0.3 // seconds that are left of a long silence
const hundredth = (value: number) => Math.round(value * 100) / 100
const between = (least: number, value: number, most: number) => Math.max(least, Math.min(most, value))

/** Everything that can be done to one sound of the story; times are seconds of what is heard of it. The file itself is never changed. */
export function useSoundTools(idOf: () => string | undefined) {
  const story = useStory()
  const studio = useStudio()
  const id = computed(idOf)
  const edit = computed<Edit>(() => (id.value && story.project.edits[id.value]) || {})
  const sound = computed(() => (id.value ? editedSound(story.project, id.value, story.chosen.get(id.value)) : undefined))
  const length = computed(() => (sound.value ? seconds(sound.value.sound) : 0))
  const points = computed(() => (sound.value ? curveOf(edit.value, sound.value) : []))
  const changed = computed(() => Object.entries(edit.value).some(([key, value]) => key !== 'paces' && value !== undefined))

  const change = (by: Edit) => id.value && studio.edit(id.value, by)
  /** Runs only when there is a sound to change. */
  const on = <A extends unknown[]>(make: (now: NonNullable<typeof sound.value>, ...args: A) => Edit) => (...args: A) => sound.value && change(make(sound.value, ...args))
  const inside = (time: number) => Boolean(sound.value) && time > SHORTEST / 2 && length.value - time > SHORTEST / 2
  const cut = computed(() => edit.value.cut ?? [0, 0])

  return {
    edit, sound, length, points, changed, change, inside,
    gain: (decibels: number) => change({ gain: between(GAIN.least, Math.round(decibels * 2) / 2, GAIN.most) }),
    fade: (comes: number, goes: number) => change({ fade: [hundredth(between(0, comes, length.value)), hundredth(between(0, goes, length.value))] }),
    speed: (next: number) => change(speedEdit(edit.value, hundredth(between(SPEEDS.least, next, SPEEDS.most)))),
    mute: () => change({ muted: !edit.value.muted }),
    /** Without a value, that effect is gone. */
    effect: (by: Effects) => change({ effects: { ...edit.value.effects, ...by } }),
    effects: (all: Effects | undefined) => change({ effects: all && { ...all, reversed: edit.value.effects?.reversed } }),
    reverse: on((now) => turnedRound(edit.value, now)),
    silenceAt: (time: number) => inside(time) && on((now) => withSilence(edit.value, now, time, time, PAUSE))(),
    takeOut: on((now, from: number, to: number) => withSilence(edit.value, now, from, to, 0)),
    hush: on((now, from: number, to: number) => withRaised(edit.value, now, from, to, 2 * REACH.least)),
    raise: on((now, from: number, to: number, by: number) => withRaised(edit.value, now, from, to, by)),
    learnNoise: on((now, from: number, to: number) => withNoise(edit.value, now, from, to)),
    tighten: on((now) => withShortSilences(edit.value, now, REST)),
    keepOnly: (from: number, to: number) => change({ cut: [cut.value[0] + from, cut.value[1] + length.value - to] }),
    cutBefore: (time: number) => inside(time) && change({ cut: [cut.value[0] + time, cut.value[1]] }),
    cutAfter: (time: number) => inside(time) && change({ cut: [cut.value[0], cut.value[1] + length.value - time] }),
    addPoint: on((now, point: CurvePoint) => withPoint(edit.value, now, point)),
    movePoint: on((now, index: number, point: CurvePoint) => withMovedPoint(edit.value, now, index, point)),
    removePoint: on((now, index: number) => withoutPoint(edit.value, now, index)),
    curve: on((now, shares: readonly (readonly [number, number])[]) => withShape(edit.value, now, shares)),
    mend: () => change({ splices: [] }),
    uncut: () => change({ cut: [0, 0] }),
    reset: () => id.value && studio.reset(id.value),
  }
}
export type SoundTools = ReturnType<typeof useSoundTools>
