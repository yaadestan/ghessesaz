import { RATE, type Samples } from '../audio/signal'
import type { Feeling, Instrument, Part } from '../library/soundBrief'
import { add, band, dice, empty, finished, noise, pickFrom, room } from './tools'

/** Writes and plays a small instrumental piece, without a model and without a network. The same seed gives the same piece. */

interface Mood {
  /** Steps of the scale in semitones. */
  scale: readonly number[]
  /** Chords as places in the scale, two bars of four beats each half. */
  chords: readonly number[]
  beats: number // a minute
  root: number // MIDI
  /** Which eighths of a bar the melody likes; the first is always played. */
  rhythms: readonly string[]
}
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const LYDIAN = [0, 2, 4, 6, 7, 9, 11]
const MOODS: Record<Feeling, Mood> = {
  calm: { scale: MAJOR, chords: [0, 5, 3, 4], beats: 66, root: 65, rhythms: ['x...x...', 'x...x.x.', 'x.......'] },
  playful: { scale: MAJOR, chords: [0, 3, 0, 4], beats: 116, root: 67, rhythms: ['x.xxx.x.', 'x.x.xxx.', 'xxx.x.x.'] },
  adventure: { scale: MAJOR, chords: [0, 4, 5, 3], beats: 108, root: 62, rhythms: ['x..xx.x.', 'x..xx...', 'x.x.x.xx'] },
  mystery: { scale: MINOR, chords: [0, 5, 3, 4], beats: 78, root: 62, rhythms: ['x..x..x.', 'x.....x.', 'x..x....'] },
  sad: { scale: MINOR, chords: [0, 3, 5, 4], beats: 62, root: 64, rhythms: ['x...x...', 'x.....x.', 'x...x.x.'] },
  magic: { scale: LYDIAN, chords: [0, 1, 0, 5], beats: 84, root: 69, rhythms: ['xxxxx.x.', 'x.xxx...', 'xxx.x...'] },
}
const LAST = 4 // seconds in which the last chord dies away

type Play = (hertz: number, seconds: number, chance: () => number) => Samples
const TURN = 2 * Math.PI

/** Bell-like tones: a few partials that die away one after another. */
const bell = (partials: readonly (readonly [ratio: number, gain: number, decay: number])[]): Play => (hertz, seconds) => {
  const sound = empty(Math.min(seconds + 1.6, 4))
  for (const [ratio, gain, decay] of partials) {
    if (hertz * ratio > RATE * 0.45) continue
    for (let i = 0; i < sound.length; i++) sound[i]! += Math.sin((TURN * hertz * ratio * i) / RATE) * gain * Math.exp(-i / RATE / decay) * Math.min(1, i / 48)
  }
  return sound
}
/** A plucked or struck string (Karplus and Strong). `bright` 0 to 1, `ring` in seconds, `courses` strings a little apart. */
const string = (bright: number, ring: number, courses = 1): Play => (hertz, seconds, chance) => {
  const sound = empty(Math.min(seconds + ring, 4))
  for (let course = 0; course < courses; course++) {
    const period = RATE / (hertz * (1 + (course - (courses - 1) / 2) * 0.0022)) - 0.5
    const size = Math.floor(period)
    const share = period - size
    const start = band(noise(size / RATE, chance), 900 + bright * 7000, 1, 'low')
    const line = new Float32Array(sound.length)
    const keep = 10 ** (-3 / (hertz * ring))
    for (let i = 0; i < line.length; i++) {
      const at = (back: number) => (i - back >= 0 ? line[i - back]! : 0)
      const back = at(size) * (1 - share) + at(size + 1) * share
      const further = at(size + 1) * (1 - share) + at(size + 2) * share
      line[i] = i < start.length ? start[i]! : (back + further) * 0.5 * keep
      sound[i]! += line[i]! / courses
    }
  }
  return sound
}
/** A voice that is held, like a flute or soft strings. */
const held = (partials: readonly number[], breath: number, comes: number, shake: number): Play => (hertz, seconds, chance) => {
  const length = seconds + 0.25
  const sound = empty(length)
  const air = breath ? band(noise(length, chance), hertz * 2, 0.3) : sound
  let phase = 0
  for (let i = 0; i < sound.length; i++) {
    const time = i / RATE
    phase += (TURN * hertz * (1 + shake * Math.sin(TURN * 5.2 * time) * Math.min(1, time * 2))) / RATE
    const shape = Math.min(1, time / comes, (length - time) / 0.22)
    let x = 0
    for (let k = 0; k < partials.length; k++) if (hertz * (k + 1) < RATE * 0.45) x += Math.sin(phase * (k + 1)) * partials[k]!
    sound[i] = (x + air[i]! * breath) * Math.max(0, shape)
  }
  return sound
}

const box = bell([[1, 1, 0.9], [2, 0.25, 0.6], [3.01, 0.35, 0.3], [5.4, 0.12, 0.12]])
const glocken = bell([[1, 1, 0.7], [2.76, 0.4, 0.25], [5.4, 0.2, 0.1]])
const piano = string(0.35, 2.4, 2)
const santur = string(0.95, 1.8, 3)
const setar = string(0.7, 1.1)
const pluck = string(0.4, 0.7)
const flute = held([1, 0.28, 0.1], 0.9, 0.07, 0.004)
const reed = held([1, 0.7, 0.55, 0.4, 0.3, 0.2, 0.12], 0.12, 0.09, 0.006)
const soft = held([1, 0.45, 0.25, 0.14, 0.07], 0, 0.35, 0.002)

/** Who plays the melody, the broken chords and the ground, and how loud. */
const BANDS: Record<Instrument, { melody: Play; chords: Play; ground?: Play; octave: number; mix: readonly [number, number, number] }> = {
  box: { melody: box, chords: box, octave: 1, mix: [0.8, 0.3, 0] },
  persian: { melody: santur, chords: santur, ground: flute, octave: 0, mix: [0.9, 0.35, 0.12] },
  strings: { melody: reed, chords: setar, octave: 0, mix: [0.28, 0.6, 0] },
  piano: { melody: piano, chords: piano, ground: soft, octave: 0, mix: [0.9, 0.4, 0.06] },
  toys: { melody: glocken, chords: pluck, octave: 1, mix: [0.6, 0.6, 0] },
  orchestra: { melody: flute, chords: pluck, ground: soft, octave: 0, mix: [0.4, 0.45, 0.14] },
}

const hertzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** What to compose; `seconds` is about how long. */
export interface Piece {
  part: Part
  feeling: Feeling
  instrument: Instrument
  seconds: number
  seed: number
}

export function compose({ part, feeling, instrument, seconds, seed }: Piece): Samples {
  const chance = dice(seed)
  const mood = MOODS[feeling]
  const players = BANDS[instrument]
  const under = part === 'music'
  const wanted = Math.max(1, Math.round(((seconds - (under ? 0 : LAST)) * mood.beats) / 60 / 4))
  const bars = under ? Math.max(2, wanted) : wanted
  // The tempo gives way a little, so that whole bars fill the wanted length.
  const eighth = Math.max(0.12, (seconds - (under ? 0 : LAST)) / bars / 8)
  const whole = empty(under ? bars * 8 * eighth : seconds)
  const note = (degree: number, octave = 0) => mood.root + 12 * (octave + Math.floor(degree / 7)) + mood.scale[((degree % 7) + 7) % 7]!
  const human = () => 0.8 + chance() * 0.3
  // Music under a story is repeated, so what still sounds at its end goes on at its start.
  const play = (player: Play, midi: number, at: number, length: number, gain: number) => {
    const sound = player(hertzOf(midi), length, chance)
    add(whole, sound, at + chance() * 0.008, gain)
    if (under) add(whole, sound, at - whole.length / RATE, gain)
  }

  // Two bars of an idea, its answer, and the idea again: what is heard twice is remembered.
  const idea = Array.from({ length: 2 }, () => ({ rhythm: pickFrom(chance, mood.rhythms), steps: Array.from({ length: 8 }, () => pickFrom(chance, [-1, 0, 1, 1, 2, -2])) }))
  let place = 4
  for (let bar = 0; bar < bars; bar++) {
    const slow = part === 'outro' ? 1 : 0
    const start = bar * 8 * eighth
    const chord = !under && bar === bars - 1 ? 4 : mood.chords[bar % 4]!
    const { rhythm, steps } = idea[bar % 2]!
    const answer = bar % 4 >= 2
    const tones = [chord, chord + 2, chord + 4]
    const [loud, soft_, low] = players.mix

    if (players.ground) play(players.ground, note(chord, -1), start, 8 * eighth, low)
    const pattern = [0, 1, 2, 1, 0, 1, 2, 1]
    for (let i = 0; i < 8; i += under || slow || mood.beats < 80 ? 2 : 1) play(players.chords, note(tones[pattern[i]!]!, players.octave - 1), start + i * eighth, eighth * 2, soft_ * human() * (i ? 0.75 : 1))

    // Under a voice the melody only appears now and then.
    if (under && bar % 4 !== 0) continue
    for (let i = 0; i < 8; i++) {
      if (rhythm[i] !== 'x' || (slow && i % 2)) continue
      place += answer ? -steps[i]! : steps[i]!
      if (i % 4 === 0) place = tones.map((tone) => tone + 7 * Math.round((place - tone) / 7)).sort((a, b) => Math.abs(a - place) - Math.abs(b - place))[0]!
      place = Math.max(0, Math.min(9, place))
      const length = (rhythm.slice(i + 1).search('x') + 1 || 8 - i) * eighth
      play(players.melody, note(place, players.octave), start + i * eighth, length, loud * human() * (under ? 0.4 : 1))
    }
  }
  if (!under) {
    // Home: the first chord, rolled from below.
    const home = bars * 8 * eighth
    for (const [i, degree] of [0, 2, 4, 7].entries()) play(degree === 7 ? players.melody : players.chords, note(degree, players.octave - (degree === 7 ? 0 : 1)), home + i * (part === 'outro' ? 0.16 : 0.07), LAST - 1, players.mix[degree === 7 ? 0 : 1] * 1.1)
    if (players.ground) play(players.ground, note(0, -1), home, LAST - 1, players.mix[2])
  }
  return finished(room(whole), under ? 1e-3 : 0.005, under ? 1e-3 : 1.5)
}
