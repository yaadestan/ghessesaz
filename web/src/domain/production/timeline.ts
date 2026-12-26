import type { CurvePoint } from '../audio/curve'
import type { Pace } from '../audio/tempo'
import type { Effects } from './effects'
import type { Splice } from './shaping'
import { concat, levels, meanSquare, percentile, RATE, silence, type Samples } from '../audio/signal'
import { plainText } from '../story/delivery'
import { restBetween } from '../prosody/score'
import type { RestStyle } from '../prosody/style'
import type { Overlap } from '../story/story'
import { heardPart, makeRoom, startOver } from './overlap'
import { isSegment, type Beat, type Segment } from './segment'

const LEVEL = 0.1 // RMS of the spoken parts
const PEAK = 0.89
const MUSIC = { lead: 1.5, tail: 2, underSpeech: -18, fade: 1.5 }
/** Music before and after the story: how loud beside speech, how long at most, and how long it goes on under the first words or starts before the last ones end. */
const FRAME = { level: -6, longest: 30, over: 2.5, fadeIn: 0.05, fadeOut: 2.5, rise: 1.5 }
const AMBIENCE = { underSpeech: -20, fade: 1 }
/** Music that comes up where nobody speaks: how much, after how long a rest, and how fast it comes and goes. */
const REST = { up: 7, least: 1.8, comes: 0.7, goes: 0.5 }
const SEAM = 0.5 // seconds in which a repeated sound flows into its own start

/** What the user changed of one beat in the studio. */
export interface Edit {
  /** Seconds of silence before it, in place of the usual breath. */
  gap?: number
  /** Louder or quieter, in dB. */
  gain?: number
  /** It keeps its place, but is not heard. */
  muted?: boolean
  /** Seconds that are cut off its start and its end. */
  cut?: readonly [start: number, end: number]
  /** Seconds in which it comes and goes. */
  fade?: readonly [comes: number, goes: number]
  /** All of it faster or slower; 1 is as it was made. */
  speed?: number
  /** Words that are drawn out or said faster. */
  paces?: readonly WordPace[]
  /** Parts that are taken out of it, and silences that are let in. */
  splices?: readonly TakeSplice[]
  /** How much this line rests, when it is not as the whole story does. */
  rests?: RestStyle
  /** How its loudness goes up and down. */
  curve?: readonly TakePoint[]
  effects?: Effects
  /** A chapter with this name starts here. */
  chapter?: string
}
export interface TakePoint extends CurvePoint {
  take: string
}
export interface TakeSplice extends Splice {
  take: string
}
/** The place of the words is that in one take; in another they are somewhere else. */
export interface WordPace extends Pace {
  take: string
  words: string
  nth: number
  /** Only the «ـِ» at the end of the word. */
  ending?: boolean
}
/** The least that is left of a clip after cutting, in seconds. */
export const SHORTEST = 0.1
const CLICK = 0.01 // seconds; a cut that comes at once is heard as a click

/** What the user set for everything one character says, or for all sounds of the scene. */
export interface Track {
  /** Louder or quieter, in dB. */
  gain?: number
  muted?: boolean
  /** Only the tracks with this are heard, when there is one. */
  solo?: boolean
  /** Of a character: for everything it says. */
  effects?: Effects
  /** Of a character: how fast it reads everything; 1 is as it was made, and nothing lets the program slow down what is too fast to follow. */
  speed?: number
  /** Of a character: it says everything from its calm clip, so that every mood is surely the same voice. */
  steady?: boolean
  /** Of music: it comes up where nobody speaks. */
  rises?: boolean
}
/** The track of the sounds that nobody says. */
export const SCENE = '*'
/** The track of all music. */
export const SCORE = '%'
/** The track of the backgrounds that go on under the story. */
export const BACKGROUND = '&'

/** `sound` is at the usual loudness once it is part of a `Backing`. */
export interface Music {
  name: string
  sound: Samples
  /** Louder or quieter than usual under speech, in dB. */
  gain: number
}

/** A sound at its place in the story; `start` is in samples. */
export interface Clip {
  id: string
  /** The entry of the script it begins with. */
  entry: string
  label: string
  /** The speaker; nothing for a sound of the scene. */
  speaker?: string
  /** Seconds between the end of everything before it and its start; less than nothing when it begins over that. */
  gap: number
  start: number
  overlap?: Overlap
  /** Where the voice before it falls silent; only when this one may begin before that. */
  onto?: number
  /** At the usual loudness; `gain` is what the user made of it, as a factor. */
  sound: Samples
  gain: number
  /** It keeps its place, but is not heard. */
  muted: boolean
  /** It has no sound yet; its length is a guess. */
  planned?: boolean
}

/** A background from one place in the story to another, in samples. */
export interface Bed {
  id: string
  label: string
  start: number
  end: number
  sound: Samples
  /** Louder or quieter than usual, in dB. */
  gain: number
}

/** Where a story can have music: before it, under it and after it. */
export const SCORES = ['intro', 'music', 'outro'] as const
export type Score = (typeof SCORES)[number]

/** Everything that sounds under the clips. */
export interface Backing extends Partial<Record<Score, Music>> {
  beds: readonly Bed[]
  /** Where nobody speaks, in seconds from the first clip; only when the music comes up there. */
  rests?: readonly Rest[]
}
export type Rest = readonly [from: number, to: number]
export const NO_BACKING: Backing = { beds: [] }

export const trackOf = (clip: Pick<Clip, 'speaker'>) => clip.speaker ?? SCENE

const factor = (decibels: number) => 10 ** (decibels / 20)
const end = (clip: Clip | undefined) => (clip ? clip.start + clip.sound.length : 0)
/** Where the last sound stops; with overlaps, not always the one that began last. */
const endOf = (clips: readonly Clip[]) => clips.reduce((latest, clip) => Math.max(latest, end(clip)), 0)
const limited = (x: number) => Math.max(-1, Math.min(1, x))
const scaled = (sound: Samples, by: number) => (by === 1 ? sound : sound.map((x) => limited(x * by)))

const levelled = new WeakMap<Samples, Samples>()

/** Every take gets the same loudness, measured where someone speaks, so that no character is far away. */
export function level(sound: Samples): Samples {
  const known = levelled.get(sound)
  if (known) return known
  const block = RATE / 20
  const loudness = levels(sound, block)
  const floor = loudness.length ? percentile(loudness, 0.95) - 25 : 0
  const spoken = loudness.flatMap((db, i) => (db > floor ? [meanSquare(sound, i * block, (i + 1) * block)] : []))
  const rms = Math.sqrt(spoken.reduce((a, b) => a + b, 0) / Math.max(1, spoken.length))
  const peak = sound.reduce((top, x) => Math.max(top, Math.abs(x)), 0)
  const result = rms < 1e-4 ? sound : scaled(sound, Math.min(LEVEL / rms, PEAK / peak))
  levelled.set(sound, result)
  return isLevel(result)
}
/** Marks a sound that has the usual loudness already, where what the user made louder or quieter should stay so. */
export function isLevel(sound: Samples): Samples {
  levelled.set(sound, sound)
  return sound
}

/** A cut should not click. */
export function fade(sound: Samples, duration = 0.3): Samples {
  const size = Math.min(sound.length / 2, duration * RATE)
  return sound.map((x, i) => x * Math.min(1, i / size, (sound.length - 1 - i) / size))
}

const cues = new WeakMap<Samples, { seconds: number; sound: Samples }>()
/** The part of a sound of the scene that is heard; the same object every time. */
function cueSound(found: Samples, seconds: number): Samples {
  const known = cues.get(found)
  if (known?.seconds === seconds) return known.sound
  // An edited sound was shortened before; what its effects let ring on stays.
  const sound = fade(levelled.get(found) === found ? found : level(found.slice(0, Math.round(seconds * RATE))))
  cues.set(found, { seconds, sound })
  return sound
}

const trimmed = new WeakMap<Samples, { how: string; sound: Samples }>()
/** What is left of a sound after cutting its ends, coming and going as slowly as was asked; the same object every time. */
export function cutOff(sound: Samples, cut: Edit['cut'] = [0, 0], fades: Edit['fade'] = [0, 0]): Samples {
  if (![...cut, ...fades].some(Boolean)) return sound
  const how = [...cut, ...fades].join()
  const known = trimmed.get(sound)
  if (known?.how === how) return known.sound
  const least = SHORTEST * RATE
  const from = Math.max(0, Math.min(sound.length - least, Math.round(cut[0] * RATE)))
  const rest = sound.slice(from, Math.max(from + least, sound.length - Math.round(cut[1] * RATE)))
  const [comes, goes] = fades.map((time) => Math.min(rest.length, Math.max(CLICK, time) * RATE)) as [number, number]
  const left = rest.map((x, i) => x * Math.min(1, i / comes) * Math.min(1, (rest.length - 1 - i) / goes))
  trimmed.set(sound, { how, sound: left })
  return left
}

/** Whether a track is heard beside the others. */
export const isHeard = (tracks: Readonly<Record<string, Track>>, name: string) =>
  !tracks[name]?.muted && (Boolean(tracks[name]?.solo) || !Object.values(tracks).some(({ solo }) => solo))

/** Puts the chosen takes and the sounds of the scene in their places. What has no sound yet is left out. */
export function timeline(
  beats: readonly Beat[],
  soundOf: (id: string) => Samples | undefined,
  edits: Readonly<Record<string, Edit>> = {},
  tracks: Readonly<Record<string, Track>> = {},
  /** Of the usual rests between two lines. */
  rests = 1,
): Clip[] {
  const clips: Clip[] = []
  let said: Segment | undefined
  let pause = 0
  let latest = 0 // where the last sound so far stops
  let heard = 0 // and where the last of them falls silent
  const busy = new Map<string, number>() // where each character stops
  for (const beat of beats) {
    if (!isSegment(beat) && beat.kind === 'ambience') continue
    if (!isSegment(beat) && beat.kind === 'pause') {
      pause += beat.seconds
      continue
    }
    const found = soundOf(beat.id)
    if (!found) continue
    const spoken = isSegment(beat)
    const breath = spoken && said ? restBetween(plainText(said.text), plainText(beat.text), said.speaker === beat.speaker) * rests : 0
    const { gap = pause + breath, gain = 0, muted = false, cut, fade: fades } = edits[beat.id] ?? {}
    const track = spoken ? beat.speaker : SCENE
    const sound = cutOff(spoken ? level(found) : cueSound(found, beat.seconds), cut, fades)
    const previous = clips.at(-1)
    // Nobody begins over their own voice.
    const onto = previous && !(spoken && previous.speaker === beat.speaker) ? heard : undefined
    const overlap = onto === undefined ? undefined : beat.overlap
    const start = overlap === undefined ? latest + Math.round(Math.max(0, gap) * RATE) : Math.max(startOver(overlap, previous!, onto!, sound), (spoken && busy.get(beat.speaker)) || 0)
    const clip: Clip = {
      id: beat.id,
      entry: spoken ? beat.lineIds[0]! : beat.id,
      label: spoken ? plainText(beat.text) : beat.label,
      ...(spoken && { speaker: beat.speaker }),
      gap: (start - latest) / RATE,
      start,
      ...(overlap !== undefined && { overlap }),
      ...(onto !== undefined && { onto }),
      sound,
      gain: factor(gain + (tracks[track]?.gain ?? 0)),
      muted: muted || !isHeard(tracks, track),
    }
    clips.push(clip)
    latest = Math.max(latest, end(clip))
    heard = Math.max(heard, start + (heardPart(sound)?.[1] ?? sound.length))
    if (spoken) busy.set(beat.speaker, end(clip))
    if (spoken) said = beat
    pause = 0
  }
  return makeRoom(clips)
}

/** A clip with the silence before it, on one of the tracks that are played side by side. */
export interface Part {
  track: number
  sound: Samples
}

/**
 * The clips with the silence before each, so that joining those of one track end to end and playing the tracks together gives the story.
 * There is one track unless clips overlap. With music, they leave room for its start and end.
 */
export function partsOf(clips: readonly Clip[], backing: Backing = NO_BACKING): Part[] {
  const ends: number[] = [] // of each track so far
  const last = clips.reduce<Clip | undefined>((found, clip) => (end(clip) >= end(found) ? clip : found), undefined)
  return clips.map((clip) => {
    const free = ends.findIndex((until) => until <= clip.start)
    const track = free < 0 ? ends.length : free
    const before = ends[track]
    ends[track] = end(clip)
    const sound = concat([
      silence((clip.start - (before ?? 0)) / RATE + (before === undefined ? leadOf(backing) : 0)),
      clip.muted ? new Float32Array(clip.sound.length) : scaled(clip.sound, clip.gain),
      silence(clip === last ? tailOf(backing) : 0),
    ])
    return { track, sound }
  })
}

/** The backgrounds of the scenes: each lasts from its place in the script to the next one. */
export function bedsOf(beats: readonly Beat[], clips: readonly Clip[], soundOf: (id: string) => Samples | undefined, { gain = 0 }: Track = {}): Bed[] {
  const ends = new Map(clips.map((clip) => [clip.id, end(clip)]))
  const beds: Bed[] = []
  let now = 0
  let open: Bed | undefined
  const close = () => {
    if (open && now > open.start) beds.push({ ...open, end: now })
    open = undefined
  }
  for (const beat of beats) {
    if (isSegment(beat) || beat.kind !== 'ambience') {
      now = Math.max(now, ends.get(beat.id) ?? 0)
      continue
    }
    close()
    const sound = beat.label ? soundOf(beat.id) : undefined
    if (sound) open = { id: beat.id, label: beat.label, start: now, end: now, sound: level(sound), gain }
  }
  close()
  return beds
}

/** One round of a sound that is repeated: its end already flows into its start. */
function round(sound: Samples): Samples {
  const seam = Math.min(Math.floor(sound.length / 4), SEAM * RATE)
  const once = sound.slice(0, sound.length - seam)
  for (let i = 0; i < seam; i++) once[i] = sound[i]! * Math.sqrt(i / seam) + sound[once.length + i]! * Math.sqrt(1 - i / seam)
  return once
}

/** The stretches without a voice, also before the first word and after the last one. */
export function restsOf(clips: readonly Clip[]): Rest[] {
  const spoken = clips.filter(({ speaker }) => speaker)
  let latest = 0
  const ends = [-Infinity, ...spoken.map((clip) => (latest = Math.max(latest, end(clip))) / RATE)]
  const starts = [...spoken.map(({ start }) => start / RATE), Infinity]
  return ends.map((from, i): Rest => [from, starts[i]!]).filter(([from, to]) => to - from >= REST.least)
}

/** Something that sounds under the clips, repeated from `start` to `end` in samples of the finished story. */
export interface Layer {
  sound: Samples
  start: number
  end: number
  /** A factor. */
  gain: number
  /** Seconds in which it comes, and in which it goes. */
  fade: readonly [comes: number, goes: number]
  /** Seconds of the finished story in which it is louder. */
  rests?: readonly Rest[]
}

/** How loud a layer is and when, in seconds of the finished story; in between it goes evenly from one to the next. */
export function loudnessOf({ start, end, gain, fade: [comes, goes], rests = [] }: Layer): { at: number; gain: number }[] {
  const [begins, ends] = [start / RATE, end / RATE]
  const near = rests.filter(([from, to]) => to > begins && from < ends)
  const loudness = (at: number) => {
    const rest = near.find(([from, to]) => at > from && at < to)
    const up = rest ? Math.min(1, (at - rest[0]) / REST.comes, (rest[1] - at) / REST.goes) : 0
    return gain * (1 + (factor(REST.up) - 1) * up) * Math.max(0, Math.min(1, comes ? (at - begins) / comes : 1, goes ? (ends - at) / goes : 1))
  }
  const turns = near.flatMap(([from, to]) => [from, from + REST.comes, to - REST.goes, to])
  const times = [begins, begins + comes, ends - goes, ends, ...turns.filter((at) => at > begins && at < ends)]
  return [...new Set(times)].sort((a, b) => a - b).map((at) => ({ at, gain: loudness(at) }))
}

/** How long the music before or after the story is, in seconds. */
const frameOf = (music: Music | undefined) => (music ? Math.min(FRAME.longest, music.sound.length / RATE) : 0)
/** Seconds that the story starts later because of its music. */
export const leadOf = ({ intro, music }: Backing) => Math.max(music ? MUSIC.lead : 0, frameOf(intro) - FRAME.over)
/** Seconds of music after the last word. */
const tailOf = ({ outro, music }: Backing) => Math.max(music ? MUSIC.tail : 0, frameOf(outro) - FRAME.over)

export const hasBacking = ({ beds, ...scores }: Backing) => SCORES.some((score) => scores[score]) || beds.length > 0

/** The length of the finished story in samples. */
export const lengthOf = (clips: readonly Clip[], backing: Backing = NO_BACKING) => (clips.length ? endOf(clips) + Math.round(leadOf(backing) * RATE) + Math.round(tailOf(backing) * RATE) : 0)

/** The music and the backgrounds of a story of this length. */
export function layersOf(backing: Backing, length: number): Layer[] {
  const { intro, music, outro, beds, rests } = backing
  const lead = Math.round(leadOf(backing) * RATE)
  const spoken = length - Math.round(tailOf(backing) * RATE)
  const layer = (sound: Samples, start: number, end: number, decibels: number, comes: number, goes = comes): Layer => {
    const [from, to] = [Math.max(0, start), Math.min(length, end)]
    const half = (to - from) / 2 / RATE
    return { sound: to - from > sound.length ? round(sound) : sound, start: from, end: to, gain: factor(decibels), fade: [Math.min(comes, half), Math.min(goes, half)] }
  }
  const last = spoken - FRAME.over * RATE
  return [
    ...(intro ? [layer(intro.sound, 0, frameOf(intro) * RATE, FRAME.level + intro.gain, FRAME.fadeIn, FRAME.fadeOut)] : []),
    ...(music ? [layer(music.sound, lead - MUSIC.lead * RATE, spoken + MUSIC.tail * RATE, MUSIC.underSpeech + music.gain, MUSIC.fade)].map((under) => ({ ...under, rests: restsUnder(rests, backing) })) : []),
    ...(outro ? [layer(outro.sound, last, last + frameOf(outro) * RATE, FRAME.level + outro.gain, FRAME.rise, FRAME.fadeOut)] : []),
    ...beds.map((bed) => layer(bed.sound, lead + bed.start, lead + bed.end, AMBIENCE.underSpeech + bed.gain, AMBIENCE.fade)),
  ].filter(({ sound, start, end }) => sound.length && end > start)
}
/** The rests in seconds of the finished story; music that opens or closes it is not disturbed. */
const restsUnder = (rests: Backing['rests'] = [], backing: Backing): Rest[] =>
  rests.filter(([from, to]) => !(from === -Infinity && backing.intro) && !(to === Infinity && backing.outro)).map(([from, to]) => [from + leadOf(backing), to + leadOf(backing)])

/** Where the music of a place sounds, in seconds of the finished story. */
export function placeOf(backing: Backing, score: Score, length: number): readonly [start: number, end: number] {
  const [lead, spoken] = [leadOf(backing), length / RATE - tailOf(backing)]
  if (score === 'intro') return [0, frameOf(backing.intro)]
  if (score === 'music') return [lead - MUSIC.lead, spoken + MUSIC.tail]
  return [Math.max(0, spoken - FRAME.over), length / RATE]
}

/** The music and all backgrounds as one sound of this length. */
export function backgroundOf(backing: Backing, length: number): Samples {
  const whole = new Float32Array(length)
  for (const layer of layersOf(backing, length)) {
    const { sound } = layer
    const start = Math.round(layer.start)
    const points = loudnessOf(layer)
    points.slice(1).forEach((next, n) => {
      const last = points[n]!
      const [from, to] = [Math.round(last.at * RATE), Math.min(Math.round(next.at * RATE), length)]
      const step = (next.gain - last.gain) / Math.max(1, to - from)
      for (let i = from; i < to; i++) whole[i]! += sound[(i - start) % sound.length]! * (last.gain + step * (i - from))
    })
  }
  return whole
}

/** Everything together; where much sounds at once it can be louder than a file may have. */
export function together(clips: readonly Clip[], backing: Backing = NO_BACKING): Samples {
  const whole = backgroundOf(backing, lengthOf(clips, backing))
  const lead = Math.round(leadOf(backing) * RATE)
  for (const { sound, start, gain, muted } of clips) {
    if (muted) continue
    for (let i = 0; i < sound.length; i++) whole[lead + start + i]! += limited(sound[i]! * gain)
  }
  return whole
}
export const mix = (clips: readonly Clip[], backing: Backing = NO_BACKING): Samples => together(clips, backing).map(limited)
