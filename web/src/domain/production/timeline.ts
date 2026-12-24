import { concat, levels, meanSquare, percentile, RATE, silence, type Samples } from '../audio/signal'
import { isSegment, type Beat } from './segment'

const LEVEL = 0.1 // RMS of the spoken parts
const PEAK = 0.89
const GAP = { sameSpeaker: 0.3, turn: 0.45 }
const MUSIC = { lead: 1.5, tail: 2, underSpeech: -18, fade: 1.5 }

/** What the user changed of one beat in the studio. */
export interface Edit {
  /** Seconds of silence before it, in place of the usual breath. */
  gap?: number
  /** Louder or quieter, in dB. */
  gain?: number
}

export interface Music {
  name: string
  sound: Samples
  /** Louder or quieter than usual under speech, in dB. */
  gain: number
}

/** A sound at its place in the story; `start` is in samples. */
export interface Clip {
  id: string
  label: string
  /** The speaker; nothing for a sound of the scene. */
  speaker?: string
  gap: number
  start: number
  sound: Samples
}

const factor = (decibels: number) => 10 ** (decibels / 20)
const end = (clip: Clip | undefined) => (clip ? clip.start + clip.sound.length : 0)
const scaled = (sound: Samples, by: number) => (by === 1 ? sound : sound.map((x) => Math.max(-1, Math.min(1, x * by))))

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
  return result
}

/** A cut should not click. */
function fade(sound: Samples, duration = 0.3): Samples {
  const size = Math.min(sound.length / 2, duration * RATE)
  return sound.map((x, i) => x * Math.min(1, i / size, (sound.length - 1 - i) / size))
}

/** Puts the chosen takes and the sounds of the scene in their places. What has no sound yet is left out. */
export function timeline(beats: readonly Beat[], soundOf: (id: string) => Samples | undefined, edits: Readonly<Record<string, Edit>> = {}): Clip[] {
  const clips: Clip[] = []
  let speaker: string | undefined
  let pause = 0
  for (const beat of beats) {
    if (!isSegment(beat) && beat.kind === 'pause') {
      pause += beat.seconds
      continue
    }
    const found = soundOf(beat.id)
    if (!found) continue
    const spoken = isSegment(beat)
    const breath = spoken && speaker ? (speaker === beat.speaker ? GAP.sameSpeaker : GAP.turn) : 0
    const { gap = pause + breath, gain = 0 } = edits[beat.id] ?? {}
    const sound = spoken ? level(found) : fade(level(found.slice(0, Math.round(beat.seconds * RATE))))
    clips.push({
      id: beat.id,
      label: spoken ? beat.text : beat.label,
      ...(spoken && { speaker: beat.speaker }),
      gap,
      start: end(clips.at(-1)) + Math.round(gap * RATE),
      sound: scaled(sound, factor(gain)),
    })
    if (spoken) speaker = beat.speaker
    pause = 0
  }
  return clips
}

/** The clips with the silence before each, so that joining them end to end gives the story. With music, they leave room for its start and end. */
export function partsOf(clips: readonly Clip[], music?: Music): Samples[] {
  return clips.map((clip, i) =>
    concat([
      silence((clip.start - end(clips[i - 1])) / RATE + (i === 0 ? leadOf(music) : 0)),
      clip.sound,
      silence(music && i === clips.length - 1 ? MUSIC.tail : 0),
    ]),
  )
}

/** The music under a story of this length: repeated, quiet, fading in and out. */
export function musicBed({ sound, gain }: Music, length: number): Samples {
  const source = level(sound)
  if (!source.length) return new Float32Array(length)
  const quiet = factor(MUSIC.underSpeech + gain)
  return fade(new Float32Array(length).map((_, i) => source[i % source.length]! * quiet), MUSIC.fade)
}

/** Seconds that the story starts later because of its music. */
export const leadOf = (music: Music | undefined) => (music ? MUSIC.lead : 0)

export function mix(clips: readonly Clip[], music?: Music): Samples {
  const speech = concat(partsOf(clips, music))
  if (!music) return speech
  const bed = musicBed(music, speech.length)
  return speech.map((x, i) => Math.max(-1, Math.min(1, x + bed[i]!)))
}
