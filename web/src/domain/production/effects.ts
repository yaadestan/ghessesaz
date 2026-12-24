import { stretch } from '../audio/tempo'
import { fft, percentile, RATE, type Samples } from '../audio/signal'
import { band, room } from '../synthesis/tools'

/** What can be done to the character of a sound. Nothing is set when it is as it was made. */
export interface Effects {
  /** Higher or lower, in semitones; its length stays. */
  pitch?: number
  /** Louder or quieter low, middle and high tones, in dB. */
  bass?: number
  middle?: number
  treble?: number
  /** From 0 to 1: noise taken away, quiet and loud parts brought together, echo, and the room around it. */
  clean?: number
  /** Where nothing but the noise is heard, in seconds of that take; without it the noise is worked out from the quiet moments. */
  noise?: { from: number; to: number; take: string }
  /** From 0 to 1: sharp «س» softened, and the clicks of a mouth and the puffs on a microphone taken away. */
  hiss?: number
  clicks?: number
  even?: number
  echo?: number
  room?: number
  /** Through what, or from where, it is heard. */
  colour?: Colour
  /** From its end to its start. */
  reversed?: boolean
}
export type Colour = 'phone' | 'radio' | 'wall' | 'robot'

type Biquad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number]
/** Filters of the "Audio EQ Cookbook" by Robert Bristow-Johnson. */
function shelf(frequency: number, decibels: number, high: boolean): Biquad {
  const a = 10 ** (decibels / 40)
  const w = (2 * Math.PI * frequency) / RATE
  const cos = Math.cos(w) * (high ? -1 : 1)
  const root = 2 * Math.sqrt(a) * (Math.sin(w) / Math.SQRT2)
  const a0 = a + 1 + (a - 1) * cos + root
  const sign = high ? -1 : 1
  return [(a * (a + 1 - (a - 1) * cos + root)) / a0, (sign * 2 * a * (a - 1 - (a + 1) * cos)) / a0, (a * (a + 1 - (a - 1) * cos - root)) / a0, (sign * -2 * (a - 1 + (a + 1) * cos)) / a0, (a + 1 + (a - 1) * cos - root) / a0]
}
function bell(frequency: number, decibels: number): Biquad {
  const a = 10 ** (decibels / 40)
  const w = (2 * Math.PI * frequency) / RATE
  const alpha = Math.sin(w) / 1.4
  const a0 = 1 + alpha / a
  return [(1 + alpha * a) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha * a) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha / a) / a0]
}
function filtered(sound: Samples, [b0, b1, b2, a1, a2]: Biquad): Samples {
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  return sound.map((x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    // One by one: this runs for every sample of a story.
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
    return y
  })
}

/** Stretched and then played faster, or the other way round: other tones in the same time. */
function pitched(sound: Samples, semitones: number): Samples {
  const factor = 2 ** (semitones / 12)
  const long = stretch(sound, [], 1 / factor).sound
  return sound.map((_, i) => {
    const place = i * factor
    const at = Math.floor(place)
    if (at + 1 >= long.length) return 0
    return long[at]! + (long[at + 1]! - long[at]!) * (place - at)
  })
}

const WINDOW = 512
const STEP = WINDOW / 4
const LEARNED = 0.55 // the middle of a noise that was pointed at is about twice its quietest tenth
const FLOOR = 3.5 // the tenth quietest moment of steady noise is well under its usual strength
/** Takes away what is there all the time: for each tone, as much as is left when nobody speaks. */
function cleaned(sound: Samples, amount: number, noise: Effects['noise']): Samples {
  const hann = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))
  const frames = Array.from({ length: Math.ceil(sound.length / STEP) + 3 }, (_, k) => {
    const re = Float64Array.from(hann, (w, i) => w * (sound[(k - 3) * STEP + i] ?? 0))
    const im = new Float64Array(WINDOW)
    fft(re, im)
    return { re, im }
  })
  const among = noise ? frames.slice(Math.ceil((noise.from * RATE) / STEP) + 3, Math.floor((noise.to * RATE - WINDOW) / STEP) + 4) : []
  const learned = among.length >= 4
  const whole = learned ? among : frames.slice(3, -4)
  if (whole.length < 8) return sound
  const floors = Array.from({ length: WINDOW / 2 + 1 }, (_, bin) => percentile(whole.map(({ re, im }) => Math.hypot(re[bin]!, im[bin]!)), learned ? 0.5 : 0.1) * (learned ? LEARNED : 1))
  const least = 1 - 0.95 * amount
  const result = new Float32Array(sound.length)
  let before = new Float64Array(floors.length).fill(1)
  frames.forEach(({ re, im }, k) => {
    const gains = Float64Array.from(floors, (floor, bin) => Math.max(least, 1 - (FLOOR * amount * floor) / Math.max(1e-9, Math.hypot(re[bin]!, im[bin]!))))
    // A tone that comes and goes from one moment to the next would ring.
    gains.forEach((gain, bin) => (gains[bin] = Math.max(gain, before[bin]! * 0.6)))
    before = gains
    for (let i = 0; i < WINDOW; i++) {
      const gain = gains[Math.min(i, WINDOW - i)]!
      re[i]! *= gain
      im[i]! *= -gain // conjugated, so that the same transform goes back
    }
    fft(re, im)
    for (let i = Math.max(0, -(k - 3) * STEP); i < WINDOW && (k - 3) * STEP + i < sound.length; i++) result[(k - 3) * STEP + i]! += (re[i]! * hann[i]!) / WINDOW / 1.5
  })
  return result
}

const SHARP = { from: 4200, share: 0.3, most: 14, rise: 0.001, fall: 0.03 } // Hz, of all the power, dB, seconds
/** Holds back the high tones only while they are most of the sound, as in a sharp «س». */
function softSharp(sound: Samples, amount: number): Samples {
  const high = band(sound, SHARP.from, 0.9, 'high')
  const soft = filtered(sound, shelf(SHARP.from * 0.8, -SHARP.most, true))
  const [rise, fall] = [SHARP.rise, SHARP.fall].map((time) => 1 - Math.exp(-1 / (time * RATE))) as [number, number]
  let [top, all, held] = [0, 0, 0]
  return sound.map((x, i) => {
    top += (high[i]! ** 2 - top) * 0.01
    all += (x * x - all) * 0.01
    const wanted = all > 1e-7 ? Math.min(1, Math.max(0, top / all - SHARP.share) * 5) : 0
    held += (wanted - held) * (wanted > held ? rise : fall)
    return x + (soft[i]! - x) * amount * held
  })
}

const CLICK = { around: 0.01, reach: 14 } // seconds of what is usual here, samples that are drawn anew
/** Draws a new line over the moments that jump out of the wave, and takes the puffs under a voice away. */
function withoutClicks(sound: Samples, amount: number): Samples {
  const result = band(sound, 50 + 45 * amount, 0.8, 'high')
  const bend = result.map((x, i) => Math.abs((result[i - 1] ?? 0) - 2 * x + (result[i + 1] ?? 0)))
  const size = Math.round(CLICK.around * RATE)
  const sums = new Float64Array(bend.length + 1)
  bend.forEach((x, i) => (sums[i + 1] = sums[i]! + x))
  const least = 16 - 8 * amount
  for (let i = CLICK.reach + 1; i < bend.length - CLICK.reach - 1; i++) {
    const [from, to] = [Math.max(0, i - size), Math.min(bend.length, i + size)]
    if (bend[i]! < 0.02 || bend[i]! * (to - from) < least * (sums[to]! - sums[from]!)) continue
    const [first, last] = [i - CLICK.reach, i + CLICK.reach]
    const [a, b] = [result[first]!, result[last]!]
    for (let j = first + 1; j < last; j++) result[j] = a + ((b - a) * (j - first)) / (last - first)
    i = last
  }
  return result
}

const LOUD = -28 // dB; above it, loudness is held back
/** Holds back what is loud, so that whispers and shouts are nearer to each other. */
function evened(sound: Samples, amount: number): Samples {
  let power = 0
  const [rise, fall] = [0.005, 0.12].map((time) => 1 - Math.exp(-1 / (time * RATE))) as [number, number]
  return sound.map((x) => {
    power += (x * x - power) * (x * x > power ? rise : fall)
    const over = Math.max(0, 10 * Math.log10(power + 1e-12) - LOUD)
    return x * 10 ** ((-0.75 * amount * over) / 20)
  })
}

const longer = (sound: Samples, seconds: number): Samples => {
  const result = new Float32Array(sound.length + Math.round(seconds * RATE))
  result.set(sound)
  return result
}
const ECHO = { delay: 0.27, tail: 1.2 } // seconds
function echoed(sound: Samples, amount: number): Samples {
  const result = longer(sound, ECHO.tail)
  const delay = Math.round(ECHO.delay * RATE)
  for (let i = delay; i < result.length; i++) result[i]! += result[i - delay]! * 0.6 * amount
  return result
}

const COLOURS: Record<Colour, (sound: Samples) => Samples> = {
  phone: (sound) => band(band(band(sound, 450, 1.2, 'high'), 450, 1.2, 'high'), 2800, 1.2, 'low').map((x) => Math.tanh(4 * x) / 3),
  radio: (sound) => band(band(sound, 250, 1.4, 'high'), 4500, 1.2, 'low').map((x) => Math.tanh(7 * x) / 5),
  wall: (sound) => band(band(sound, 420, 1.4, 'low'), 700, 1.4, 'low'),
  robot: (sound) => sound.map((x, i) => x * (Math.floor((2 * 70 * i) / RATE) % 2 ? -0.3 : 1)),
}

/** The sound with its effects, in the order in which they would happen: the voice, its microphone, and the place around it. It gets longer where something dies away. */
export function treated(sound: Samples, effects: Effects = {}): Samples {
  const { pitch, bass, middle, treble, clean, noise, hiss, clicks, even, echo, room: space, colour, reversed } = effects
  let result = sound
  // What was learned from a place in the sound comes before it is turned round.
  if (clicks) result = withoutClicks(result, clicks)
  if (clean) result = cleaned(result, clean, noise)
  if (hiss) result = softSharp(result, hiss)
  if (reversed) result = result.toReversed() as Samples
  if (pitch) result = pitched(result, pitch)
  if (bass) result = filtered(result, shelf(220, bass, false))
  if (middle) result = filtered(result, bell(1300, middle))
  if (treble) result = filtered(result, shelf(4000, treble, true))
  if (even) result = evened(result, even)
  if (colour) result = COLOURS[colour](result)
  if (echo) result = echoed(result, echo)
  if (space) result = room(longer(result, 1.2 * space), 0.9 * space, 0.5 + 1.6 * space)
  return result
}

/** Effects by the name of what they sound like. */
export const PRESETS: readonly { name: string; effects: Effects }[] = [
  { name: 'رادیوی قدیمی', effects: { colour: 'radio', middle: 3 } },
  { name: 'غار', effects: { room: 0.7, echo: 0.35 } },
  { name: 'اتاق', effects: { room: 0.25 } },
  { name: 'کوهستان', effects: { echo: 0.75 } },
  { name: 'غول', effects: { pitch: -5, bass: 5, room: 0.15 } },
  { name: 'کودک', effects: { pitch: 3, treble: 1 } },
  { name: 'کوچولو', effects: { pitch: 5, treble: 2 } },
  { name: 'آدم‌آهنی', effects: { colour: 'robot', pitch: -2, room: 0.2 } },
  { name: 'ربات کوچولو', effects: { colour: 'robot', pitch: 3, treble: 2 } },
  { name: 'رؤیا', effects: { room: 0.6, treble: -5, echo: 0.2 } },
  { name: 'گوینده', effects: { clean: 0.4, even: 0.5, bass: 2, treble: 2 } },
  { name: 'ضبط خانگی', effects: { clean: 0.6, clicks: 0.5, hiss: 0.4, even: 0.4 } },
]
/** Those that make another character of a voice, and not another place or a better recording. */
export const VOICE_PRESETS = PRESETS.filter(({ name }) => ['ربات کوچولو', 'آدم‌آهنی', 'کودک', 'کوچولو', 'غول', 'رؤیا'].includes(name))

/** An effect of a single line comes before the one of its character. */
export function combined(ofTrack: Effects | undefined, own: Effects | undefined): Effects | undefined {
  if (!ofTrack || !own) return own ?? ofTrack
  return { ...ofTrack, ...(Object.fromEntries(Object.entries(own).filter(([, value]) => value !== undefined)) as Effects) }
}
