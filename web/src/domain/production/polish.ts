import { toneColour } from '../audio/acoustics'
import { equalised, highPassed } from '../audio/filters'
import { intoned } from '../audio/intonation'
import { decibels, levels, percentile, RATE, seconds, type Samples } from '../audio/signal'
import { pitchOf } from '../casting/voiceSample'

/** The recordings a take can be compared with: the clip it was made from, the calm clip of the same character, and those of everybody in the story. */
export interface Reference {
  clip: Samples
  calm: Samples
  cast?: readonly Samples[]
  /** The pitch that the lines from this clip have in common, in semitones. */
  pitch?: number
}

const RUMBLE = 65 // Hz; no voice goes so low
const BANDS = [150, 300, 600, 1200, 2400, 4500, 8000] // Hz
const MOST = [2, 3, 4, 4, 5, 5, 5] // dB; the lowest bands carry the pitch, which belongs to the voice
/** A short line has a colour because of its letters. The longer a take is, the more its own colour counts beside that of its clip. */
const TRUSTED = 4 // seconds
/** How far everybody comes towards the colour that they have in common, as if they stood in one room; the rest is who they are. */
const ROOM = 0.5
const EVEN = { under: 9, ratio: 2, comes: 0.008, goes: 0.12 } // dB under the loud parts, and seconds
const EDGE = 0.004 // seconds; a take should not click

/** A listener hears another person when neighbouring lines lie three semitones apart, which the speech model does by itself. */
const PITCH = { mood: 0.4, comes: 0.75, most: 3.5, mistake: 8 } // shares, and semitones

/** Where the lines of a clip should lie: at its own pitch; a mood lifts or lowers the calm voice less than its clip does. */
export function commonPitch(clip: Samples, calm: Samples): number | undefined {
  const [here, usual] = [pitchOf(clip), pitchOf(calm)]
  return here === undefined || usual === undefined ? here : usual + (here - usual) * PITCH.mood
}
/** How many semitones a take comes towards the pitch of the others. Some of the distance stays: a take that was chosen because it is higher is still higher. */
export function approach(take: Samples, wanted?: number): number {
  const pitch = pitchOf(take)
  if (pitch === undefined || wanted === undefined || Math.abs(wanted - pitch) > PITCH.mistake) return 0
  return Math.max(-PITCH.most, Math.min(PITCH.most, (wanted - pitch) * PITCH.comes))
}

const colours = new WeakMap<Samples, number[]>()
function colourOf(sound: Samples): number[] {
  if (!colours.has(sound)) colours.set(sound, toneColour(sound, BANDS))
  return colours.get(sound)!
}

/** What brings a take to the colour of its character's calm recording, and that a little to the others, in dB for each band. */
export function matching(take: Samples, { clip, calm, cast = [calm] }: Reference): number[] {
  const share = seconds(take) / (seconds(take) + TRUSTED)
  const [mine, usual, own] = [colourOf(take), colourOf(clip), colourOf(calm)]
  const common = cast.map(colourOf)
  const wanted = own.map((x, i) => x + ROOM * (common.reduce((sum, colour) => sum + colour[i]!, 0) / common.length - x))
  return BANDS.map((_, i) => Math.max(-MOST[i]!, Math.min(MOST[i]!, wanted[i]! - (usual[i]! + share * (mine[i]! - usual[i]!)))))
}

/** Loud syllables come down a little, so that the quiet ones are heard as well, in a car or beside a bed. */
export function evened(sound: Samples): Samples {
  const loud = levels(sound, RATE / 50)
  if (!loud.length) return sound
  const threshold = percentile(loud, 0.95) - EVEN.under
  const [comes, goes] = [EVEN.comes, EVEN.goes].map((time) => 1 - Math.exp(-1 / (time * RATE))) as [number, number]
  const result = new Float32Array(sound.length)
  let power = 0
  for (let i = 0; i < sound.length; i++) {
    const now = sound[i]! ** 2
    power += (now - power) * (now > power ? comes : goes)
    const over = decibels(power) - threshold
    result[i] = over > 0 ? sound[i]! * 10 ** ((-over * (1 - 1 / EVEN.ratio)) / 20) : sound[i]!
  }
  return result
}

const done = new WeakMap<Samples, { how: string; sound: Samples }>()
/** What a studio does to every recorded line: the pitch of its neighbours, no rumble, the colour of one microphone, an even level. The same object for the same wishes. */
export function polished(take: Samples, reference?: Reference): Samples {
  const gains = reference && matching(take, reference)
  const higher = Math.round(approach(take, reference?.pitch) * 10) / 10
  const how = String([higher, ...(gains ?? []).map((gain) => gain.toFixed(1))])
  const known = done.get(take)
  if (known?.how === how) return known.sound
  const clear = highPassed(intoned(take, higher), RUMBLE)
  const sound = evened(gains ? equalised(clear, BANDS, gains) : clear)
  const size = Math.min(sound.length / 2, EDGE * RATE)
  for (let i = 0; i < size; i++) {
    sound[i]! *= i / size
    sound[sound.length - 1 - i]! *= i / size
  }
  done.set(take, { how, sound })
  return sound
}
