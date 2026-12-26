import { decibels, fft, levels, median, percentile, RATE, type Samples } from './signal'

/** What can be measured about a voice without understanding the words. */
export interface VoiceTraits {
  /** Median pitch in semitones above 1 Hz; undefined when the voice is too rough to measure. */
  pitch?: number
  /** How far the pitch moves between the thirds of the sound, in semitones. */
  pitchDrift: number
  /** How far the tone colour moves between the thirds, in dB. Listeners hear it as another room. */
  toneDrift: number
}

const FRAME = 960 // 40 ms
const HOP = 480
const LOWEST = 65 // Hz
const HIGHEST = 500
const BANDS = [300, 600, 1200, 2400, 4500] // Hz
const WINDOW = 2048

export const semitones = (hertz: number) => 12 * Math.log2(hertz)
export const hertz = (tone: number) => 2 ** (tone / 12)

/** Samples from one reading of the pitch to the next, and from the start of the sound to the middle of the first. */
export const PITCH_HOP = HOP
export const PITCH_REACH = FRAME

/** Pitch in Hz every 20 ms, by normalised autocorrelation; nothing where there is no voice. */
export function pitchFrames(sound: Samples): (number | undefined)[] {
  const size = 4 * FRAME > 2048 ? 4096 : 2048
  const longest = Math.floor(RATE / LOWEST)
  const shortest = Math.floor(RATE / HIGHEST)
  const loud = percentile(levels(sound, HOP), 0.95) - 14
  const track: (number | undefined)[] = []
  for (let at = 0; at + 2 * FRAME <= sound.length; at += HOP) {
    const re = new Float64Array(size)
    const im = new Float64Array(size)
    let mean = 0
    for (let i = 0; i < 2 * FRAME; i++) mean += sound[at + i]! / (2 * FRAME)
    let energy = 0
    for (let i = 0; i < 2 * FRAME; i++) {
      re[i] = sound[at + i]! - mean
      energy += re[i]! ** 2
    }
    if (decibels(energy / (2 * FRAME)) < loud) {
      track.push(undefined)
      continue
    }
    const squares = Float64Array.from({ length: longest + 1 }, (_, i) => re[2 * FRAME - 1 - i]! ** 2)
    fft(re, im)
    for (let i = 0; i < size; i++) {
      re[i] = re[i]! ** 2 + im[i]! ** 2
      im[i] = 0
    }
    fft(re, im)
    let left = energy
    const correlation = new Float64Array(longest + 1)
    for (let lag = 0; lag <= longest; lag++) {
      correlation[lag] = re[lag]! / size / Math.sqrt(energy * Math.max(left, 1e-9))
      left -= squares[lag]!
    }
    let best = shortest
    for (let lag = shortest; lag <= longest; lag++) if (correlation[lag]! > correlation[best]!) best = lag
    if (correlation[best]! < 0.6) {
      track.push(undefined)
      continue
    }
    // The first peak that is nearly as high: a later one is an octave too low.
    for (let lag = shortest + 1; lag < best; lag++) {
      const here = correlation[lag]!
      if (here > 0.88 * correlation[best]! && here >= correlation[lag - 1]! && here >= correlation[lag + 1]!) best = lag
    }
    track.push(RATE / best)
  }
  return track
}
/** Pitch of each voiced frame in Hz. */
export const pitchTrack = (sound: Samples): number[] => pitchFrames(sound).filter((hertz) => hertz !== undefined)

/** Average spectrum of the speech in dB at some frequencies, without its loudness. */
export function toneColour(sound: Samples, bands = BANDS): number[] {
  const frames: { power: Float64Array; energy: number }[] = []
  for (let at = 0; at + WINDOW <= sound.length; at += WINDOW / 2) {
    const re = Float64Array.from({ length: WINDOW }, (_, i) => sound[at + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW)))
    const im = new Float64Array(WINDOW)
    fft(re, im)
    const power = Float64Array.from({ length: WINDOW / 2 }, (_, i) => re[i]! ** 2 + im[i]! ** 2)
    frames.push({ power, energy: power.reduce((a, b) => a + b, 0) })
  }
  if (!frames.length) return bands.map(() => 0)
  const floor = percentile(frames.map((f) => f.energy), 0.95) / 100
  const speech = frames.filter((f) => f.energy >= floor)
  const colour = bands.map((centre) => {
    const from = Math.floor(((centre / 1.4) * WINDOW) / RATE)
    const to = Math.ceil((centre * 1.4 * WINDOW) / RATE)
    let sum = 0
    for (const { power } of speech) for (let i = from; i < to; i++) sum += power[i]!
    return decibels(sum / (speech.length * (to - from)))
  })
  const mean = colour.reduce((a, b) => a + b, 0) / colour.length
  return colour.map((x) => x - mean)
}

const thirds = <T extends Samples>(sound: T) => {
  const size = Math.floor(sound.length / 3)
  return [0, 1, 2].map((i) => sound.slice(i * size, (i + 1) * size))
}
const range = (values: readonly number[]) => (values.length ? Math.max(...values) - Math.min(...values) : 0)

export function measureVoice(sound: Samples): VoiceTraits {
  const track = pitchTrack(sound).map(semitones)
  const parts = thirds(sound)
  const third = Math.ceil(track.length / 3)
  const pitches = [0, 1, 2].map((i) => track.slice(i * third, (i + 1) * third)).filter((part) => part.length > 4)
  const colours = parts.map((part) => toneColour(part))
  return {
    pitch: track.length > 8 ? median(track) : undefined,
    pitchDrift: range(pitches.map(median)),
    toneDrift: BANDS.reduce((sum, _, band) => sum + range(colours.map((c) => c[band]!)), 0) / BANDS.length,
  }
}

/**
 * Whether the level stays the same for about 0.7 s. Speech moves by many dB from one syllable to the next; the speech model
 * sometimes goes on with seconds of steady hiss, which a recogniser does not notice.
 */
export function hisses(sound: Samples): boolean {
  const level = levels(sound, RATE / 20)
  let run = 0
  for (let i = 0; i + 8 <= level.length; i++) {
    const near = level.slice(i, i + 8)
    const steady = range(near) < 5 && near.reduce((a, b) => a + b, 0) / 8 > -45
    run = steady ? run + 1 : 0
    if (run >= 6) return true
  }
  return false
}

/** Background noise against the speech, in dB: about -45 for a clean studio clip. */
export function noiseFloor(sound: Samples): number {
  const level = levels(sound, RATE / 50)
  return percentile(level, 0.05) - percentile(level, 0.95)
}
