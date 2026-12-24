import { holding } from '../audio/loudness'
import { levels, RATE, type Samples } from '../audio/signal'
import type { Overlap } from '../story/story'
import { isLevel, type Clip } from './timeline'

/** How much of a voice before it a clip that jumps in may take, by name. */
export const CUT_INS = [[0.4, 'کمی'], [0.8, 'معمولی'], [1.6, 'خیلی']] as const
export const CUT_IN = CUT_INS[1][0]
const LEAST = 0.2 // seconds: a shorter overlap is not heard as one
const NEAR = 0.07 // seconds of an overlap that was surely not meant

/** Decibels: a voice that is interrupted gives way; two that speak together share the room. */
const DIP = { interrupted: -6, together: -2.5 }
const RAMP = 0.12 // seconds in which a voice gives way, and comes back
const EDGE = 0.01 // seconds; a sound that starts in the middle of another must not click
/** In dB; where voices meet they stay under this, so that music beside them has room. */
const CEILING = -2

const extents = new WeakMap<Samples, readonly [from: number, to: number] | null>()
/** Where the sound is heard in a clip, in samples; nothing when it is silent. */
export function heardPart(sound: Samples): readonly [from: number, to: number] | undefined {
  let known = extents.get(sound)
  if (known === undefined) {
    const block = RATE / 100
    const loudness = levels(sound, block)
    const least = loudness.reduce((top, db) => Math.max(top, db), -Infinity) - 32
    const first = loudness.findIndex((db) => db > least && db > -60)
    const last = loudness.findLastIndex((db) => db > least && db > -60)
    known = first < 0 ? null : [first * block, Math.min(sound.length, (last + 1) * block)]
    extents.set(sound, known)
  }
  return known ?? undefined
}

/** Where a clip starts that begins before the one before it is over: never before that one began. */
export function startOver(overlap: Overlap, previous: Clip, onto: number, sound: Samples): number {
  const wanted = overlap === 'together' ? previous.start + (heardPart(previous.sound)?.[0] ?? 0) - (heardPart(sound)?.[0] ?? 0) : onto - Math.round(overlap * RATE)
  return Math.max(previous.start, wanted)
}

/** How many seconds of the voice before it a clip takes. */
export const overlapOf = ({ overlap, onto, start }: Clip) => (overlap === undefined || onto === undefined ? 0 : Math.max(0, (onto - start) / RATE))

/** How a clip begins: after a silence of so many seconds, or over the one before it. */
export interface Placement {
  overlap?: Overlap | undefined
  gap?: number
}

const hundredth = (value: number) => Math.round(value * 100) / 100

/** What it means to move a clip by some seconds, earlier or later: its silence gets shorter or longer, and past nothing it goes over the voice before. */
export function moved(clip: Clip, by: number): Placement {
  const over = clip.onto === undefined ? 0 : (clip.onto - clip.start) / RATE - by
  if (clip.overlap !== undefined) return over > NEAR ? { overlap: hundredth(over) } : { overlap: undefined, gap: 0 }
  const gap = clip.gap + by
  if (gap >= -NEAR || clip.onto === undefined) return { overlap: undefined, gap: hundredth(Math.max(0, gap)) }
  return { overlap: hundredth(Math.max(LEAST, over)) }
}

const ids = new WeakMap<Samples, number>()
let count = 0
const idOf = (sound: Samples) => ids.get(sound) ?? (ids.set(sound, ++count), count)

const rooms = new WeakMap<Samples, { how: string; sounds: Samples[] }>()
const endOf = ({ start, sound }: Clip) => start + sound.length

/** The part of the story in which the first of two clips gives way. */
interface Dip {
  from: number
  to: number
  factor: number
}

function dipped(clip: Clip, dips: readonly Dip[]): Samples {
  const [ramp, edge] = [RAMP * RATE, EDGE * RATE]
  return clip.sound.map((x, i) => {
    const at = clip.start + i
    const factor = dips.reduce((least, { from, to, factor }) => Math.min(least, 1 + (factor - 1) * Math.max(0, 1 - Math.max(0, from - at, at - to) / ramp)), 1)
    return x * factor * Math.min(1, i / edge, (clip.sound.length - 1 - i) / edge)
  })
}

/** The sounds of clips that meet, each turned down as far as needed, so that all are understood and together they never clip. */
function shared(members: readonly Clip[]): Samples[] {
  const dips = members.map((): Dip[] => [])
  members.forEach((later, j) => {
    members.slice(0, j).forEach((earlier, i) => {
      const [from, to] = [later.start, Math.min(endOf(earlier), endOf(later))]
      if (to <= from) return
      if (later.overlap === 'together') {
        dips[i]!.push({ from, to, factor: 10 ** (DIP.together / 20) })
        dips[j]!.push({ from, to, factor: 10 ** (DIP.together / 20) })
      } else if (later.speaker) dips[i]!.push({ from, to, factor: 10 ** (DIP.interrupted / 20) })
    })
  })
  const sounds = members.map((clip, i) => dipped(clip, dips[i]!))
  const first = members[0]!.start
  const length = Math.max(...members.map(endOf)) - first
  const [sum, voices] = [new Float32Array(length), new Uint8Array(length)]
  members.forEach((clip, i) => {
    sounds[i]!.forEach((x, at) => {
      sum[clip.start - first + at]! += x * clip.gain
      voices[clip.start - first + at]!++
    })
  })
  for (let i = 0; i < length; i++) if (voices[i]! < 2) sum[i] = 0
  const gain = holding(sum, CEILING)
  if (gain) members.forEach((clip, i) => sounds[i]!.forEach((x, at) => (sounds[i]![at] = x * gain(clip.start - first + at))))
  return sounds.map(isLevel)
}

/** Where clips overlap, their sounds are shaped for it. What is silent or muted takes no room. The same clips give the same sounds again. */
export function makeRoom(clips: readonly Clip[]): Clip[] {
  const groups: Clip[][] = []
  let until = 0
  for (const clip of clips) {
    if (clip.muted || !heardPart(clip.sound)) continue
    if (groups.length && clip.start < until) groups.at(-1)!.push(clip)
    else groups.push([clip])
    until = Math.max(until, endOf(clip))
  }
  const changed = new Map<Clip, Samples>()
  for (const members of groups) {
    if (members.length < 2) continue
    const key = members[0]!.sound
    const how = members.map((clip) => [idOf(clip.sound), clip.start - members[0]!.start, clip.gain, clip.overlap === 'together', Boolean(clip.speaker)].join()).join(';')
    let known = rooms.get(key)
    if (known?.how !== how) rooms.set(key, (known = { how, sounds: shared(members) }))
    members.forEach((clip, i) => changed.set(clip, known.sounds[i]!))
  }
  return clips.map((clip) => (changed.has(clip) ? { ...clip, sound: changed.get(clip)! } : clip))
}
