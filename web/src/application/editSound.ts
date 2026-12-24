import { curveThrough, factorOf, raised, type CurvePoint } from '@/domain/audio/curve'
import { levels, percentile, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { treated, type Effects } from '@/domain/production/effects'
import { quietPlace, shape, type Shaped } from '@/domain/production/shaping'
import { cutOff, isLevel, level, type Edit } from '@/domain/production/timeline'

/** A sound as it was made. The key says which one a change was made for: in another take, the same moment is somewhere else. */
export interface Made {
  key: string
  audio: Samples
}
/** A sound with everything the user changed about it, and the way back to the one it was made from. */
export interface Edited extends Made {
  shaped: Shaped
  /** What is heard, at the usual loudness. */
  sound: Samples
  /** Seconds that are cut off its start. */
  before: number
}

const MOST_KEPT = 4
const kept = new WeakMap<Samples, Map<string, unknown>>()
/** The same result for the same sound and the same wishes. Only the last few of a sound are kept. */
function remember<T>(sound: Samples, how: string, make: () => T): T {
  const known = kept.get(sound) ?? new Map<string, unknown>()
  kept.set(sound, known)
  const result = known.has(how) ? (known.get(how) as T) : make()
  known.delete(how)
  known.set(how, result)
  if (known.size > MOST_KEPT) known.delete(known.keys().next().value!)
  return result
}

const mine = <T extends { take: string }>(changes: readonly T[] = [], key: string) => changes.filter(({ take }) => take === key)

/** A noise that was learned from another take is not in the same place here. */
const ofTake = ({ noise, ...effects }: Effects, key: string): Effects => (noise?.take === key ? { ...effects, noise } : effects)

/** The sound with its effects, its pace, its splices and its curve; not yet cut at the ends. */
export function shapedSound({ key, audio }: Made, edit: Edit = {}): Shaped {
  const { speed = 1 } = edit
  const effects = edit.effects && ofTake(edit.effects, key)
  const [splices, curve] = [mine(edit.splices, key), mine(edit.curve, key)]
  const whole = seconds(audio)
  const paces = mine(edit.paces, key).map((pace) => (effects?.reversed ? { ...pace, from: whole - pace.to, to: whole - pace.from } : pace))
  return remember(audio, JSON.stringify([effects, paces, splices, speed, curve]), () => {
    const shaped = shape(level(effects ? remember(audio, JSON.stringify(effects), () => treated(audio, effects)) : audio), { paces, splices, speed })
    return { ...shaped, sound: isLevel(curve.length ? curved(shaped, curve) : shaped.sound) }
  })
}
const BLOCK = 48 // samples between two readings of the curve
function curved({ sound, sourceAt }: Shaped, points: readonly CurvePoint[]): Samples {
  const gainAt = curveThrough(points)
  const gains = Array.from({ length: Math.ceil(sound.length / BLOCK) + 1 }, (_, i) => factorOf(gainAt(sourceAt((i * BLOCK) / RATE))))
  return sound.map((x, i) => {
    const at = Math.floor(i / BLOCK)
    const share = (i % BLOCK) / BLOCK
    return Math.max(-1, Math.min(1, x * (gains[at]! * (1 - share) + gains[at + 1]! * share)))
  })
}

export function edited(made: Made, edit: Edit = {}): Edited {
  const shaped = shapedSound(made, edit)
  return { ...made, shaped, sound: cutOff(shaped.sound, edit.cut, edit.fade), before: edit.cut?.[0] ?? 0 }
}

// Changes, by times of what is heard

const sourceOf = ({ shaped, before }: Edited, time: number) => shaped.sourceAt(time + before)

/** Another speed; what was cut off at the ends stays cut off. */
export function speedEdit({ speed: before = 1, cut = [0, 0] }: Edit = {}, speed?: number): Edit {
  const by = before / (speed ?? 1)
  return { speed, cut: [cut[0] * by, cut[1] * by] }
}

/** A silence in place of a part, or at a moment. The edges go to the quietest places nearby. */
export function withSilence(edit: Edit, sound: Edited, from: number, to: number, silence: number): Edit {
  const [first, last] = [from, to].map((time) => quietPlace(sound.audio, sourceOf(sound, time))) as [number, number]
  return { splices: [...(edit.splices ?? []), { from: first, to: from === to ? first : Math.max(first, last), silence, take: sound.key }] }
}
const REST = { block: 0.02, under: -32 } // seconds, and dB beside the loud moments
/** Takes the middle out of every silence that is longer than this; its edges stay, so that it still sounds like the same room. */
export function withShortSilences(edit: Edit, now: Edited, longest: number): Edit {
  const loudness = levels(now.sound, REST.block * RATE)
  const least = percentile(loudness, 0.95) + REST.under
  let result = edit
  let from: number | undefined
  loudness.forEach((level, i) => {
    if (level < least) return void (from ??= i)
    const [start, end] = [(from ?? i) * REST.block, i * REST.block]
    if (start > 0 && end - start > longest * 1.2) result = { ...result, ...withSilence(result, now, start + longest / 2, end - longest / 2, 0) }
    from = undefined
  })
  return { splices: result.splices }
}
/** What is heard in this part is noise and nothing else: it is learned, and taken away everywhere. */
export const withNoise = (edit: Edit, sound: Edited, from: number, to: number): Edit => {
  const [a, b] = [sourceOf(sound, from), sourceOf(sound, to)]
  const [first, last] = edit.effects?.reversed ? [seconds(sound.audio) - b, seconds(sound.audio) - a] : [a, b]
  return { effects: { ...edit.effects, clean: edit.effects?.clean || 0.8, noise: { from: first, to: last, take: sound.key } } }
}
/** The points of the curve at the times where they are heard; those that were cut off are outside of the sound. */
export const curveOf = (edit: Edit, sound: Edited): CurvePoint[] => mine(edit.curve, sound.key).map(({ at, gain }) => ({ at: sound.shaped.heardAt(at) - sound.before, gain }))

const withCurve = (edit: Edit, { key }: Edited, points: readonly CurvePoint[]): Edit => ({ curve: [...(edit.curve ?? []).filter(({ take }) => take !== key), ...points.map(({ at, gain }) => ({ at, gain, take: key }))] })
const own = (edit: Edit, { key }: Edited) => mine(edit.curve, key)
export const withPoint = (edit: Edit, sound: Edited, { at, gain }: CurvePoint): Edit => withCurve(edit, sound, [...own(edit, sound), { at: sourceOf(sound, at), gain }])
export const withMovedPoint = (edit: Edit, sound: Edited, index: number, { at, gain }: CurvePoint): Edit => withCurve(edit, sound, own(edit, sound).map((point, i) => (i === index ? { at: sourceOf(sound, at), gain } : point)))
export const withoutPoint = (edit: Edit, sound: Edited, index: number): Edit => withCurve(edit, sound, own(edit, sound).filter((_, i) => i !== index))
export const withRaised = (edit: Edit, sound: Edited, from: number, to: number, by: number): Edit => withCurve(edit, sound, raised(own(edit, sound), sourceOf(sound, from), sourceOf(sound, to), by))
/** A whole curve, by shares of the sound's length. */
export const withShape = (edit: Edit, sound: Edited, shares: readonly (readonly [share: number, gain: number])[]): Edit => withCurve(edit, sound, shares.map(([share, gain]) => ({ at: sourceOf(sound, share * seconds(sound.sound)), gain })))

/** Backwards, or forwards again: everything that was changed at a moment goes with that moment. */
export function turnedRound(edit: Edit, { audio, key }: Made): Edit {
  const whole = seconds(audio)
  return {
    effects: { ...edit.effects, reversed: !edit.effects?.reversed },
    splices: edit.splices?.map((splice) => (splice.take === key ? { ...splice, from: whole - splice.to, to: whole - splice.from } : splice)),
    curve: edit.curve?.map((point) => (point.take === key ? { ...point, at: whole - point.at } : point)),
  }
}
