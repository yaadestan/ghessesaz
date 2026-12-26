import { pitchFrames, PITCH_HOP, PITCH_REACH } from './acoustics'
import { RATE, type Samples } from './signal'

/** A stretch in which the voice sounds without a break, in samples, and its period at each reading of the pitch. */
interface Voiced {
  from: number
  to: number
  periodAt(at: number): number
}

const FEWEST = 3 // readings; fewer are a click or a mistake
const LEAP = 1.35 // from one reading to the next; more is a mistake of an octave, or another syllable

function voicedParts(sound: Samples): Voiced[] {
  const frames = pitchFrames(sound)
  const parts: Voiced[] = []
  let first = 0
  for (let i = 0; i <= frames.length; i++) {
    const [now, before] = [frames[i], frames[i - 1]]
    if (now !== undefined && (before === undefined || Math.max(now / before, before / now) < LEAP)) {
      if (before === undefined) first = i
      continue
    }
    if (before !== undefined && i - first >= FEWEST) {
      const periods = frames.slice(first, i).map((hertz) => RATE / hertz!)
      const start = first * PITCH_HOP + PITCH_REACH
      parts.push({
        from: Math.max(0, start - PITCH_HOP / 2),
        to: Math.min(sound.length, start + (periods.length - 0.5) * PITCH_HOP),
        periodAt(at) {
          const place = Math.max(0, Math.min(periods.length - 1, (at - start) / PITCH_HOP))
          const k = Math.floor(place)
          return periods[k]! + ((periods[k + 1] ?? periods[k]!) - periods[k]!) * (place - k)
        },
      })
    }
    first = i
  }
  return parts
}

/** Where the wave goes on most like around `mark`, about one period further or back. */
function nextMark(sound: Samples, mark: number, period: number, direction: 1 | -1): number {
  const half = Math.round(period / 2)
  const slack = Math.round(period * 0.15)
  let [best, most] = [mark + direction * Math.round(period), -Infinity]
  for (let shift = -slack; shift <= slack; shift++) {
    const at = mark + direction * Math.round(period) + shift
    let alike = 0
    let power = 1e-9
    for (let i = -half; i <= half; i++) {
      const x = sound[at + i] ?? 0
      alike += x * (sound[mark + i] ?? 0)
      power += x * x
    }
    const score = alike / Math.sqrt(power)
    if (score > most) [best, most] = [at, score]
  }
  return best
}

/** One mark for each swing of the vocal cords, all at the same moment of the swing. */
function marksOf(sound: Samples, { from, to, periodAt }: Voiced): number[] {
  const middle = Math.round((from + to) / 2)
  const around = Math.round(periodAt(middle) / 2)
  let peak = middle
  for (let i = middle - around; i <= middle + around; i++) if (Math.abs(sound[i] ?? 0) > Math.abs(sound[peak]!)) peak = i
  const marks = [peak]
  for (let at = peak; at < to; ) marks.push((at = nextMark(sound, at, periodAt(at), 1)))
  for (let at = peak; at > from; ) marks.unshift((at = nextMark(sound, at, periodAt(at), -1)))
  return marks.filter((mark) => mark >= from && mark <= to)
}

/**
 * The same words by the same voice, higher or lower (PSOLA): the swings of the vocal cords come closer together or further apart, and each
 * of them keeps its form. So the size of the mouth stays, which playing a sound faster changes: that makes a child or a giant of a person.
 * Its length stays, and so does everything without a tone («س», «ش», breath, silence), sample for sample.
 */
export function intoned(sound: Samples, semitones: number): Samples {
  if (!semitones) return sound
  const factor = 2 ** (semitones / 12)
  const result = sound.slice()
  for (const part of voicedParts(sound)) {
    const marks = marksOf(sound, part)
    if (marks.length < FEWEST) continue
    const [first, last] = [marks[0]!, marks.at(-1)!]
    const made = new Float64Array(last - first + 1)
    const weight = new Float64Array(last - first + 1)
    let nearest = 0
    for (let place = first; place <= last; ) {
      while (nearest + 1 < marks.length && Math.abs(marks[nearest + 1]! - place) <= Math.abs(marks[nearest]! - place)) nearest++
      const mark = marks[nearest]!
      const after = nearest + 1 < marks.length ? marks[nearest + 1]! - mark : mark - marks[nearest - 1]!
      const before = nearest ? mark - marks[nearest - 1]! : after
      const centre = Math.round(place)
      for (let i = -before; i <= after; i++) {
        const at = centre + i - first
        if (at < 0 || at >= made.length) continue
        const share = 0.5 + 0.5 * Math.cos((Math.PI * i) / (i < 0 ? before : after))
        made[at]! += share * (sound[mark + i] ?? 0)
        weight[at]! += share
      }
      place += after / factor
    }
    // At both ends it goes over into the sound as it was.
    const edge = Math.min(made.length / 2, marks[1]! - first)
    made.forEach((x, i) => {
      const share = Math.min(1, i / edge, (made.length - 1 - i) / edge)
      result[first + i] = sound[first + i]! * (1 - share) + (x / Math.max(0.25, weight[i]!)) * share
    })
  }
  return result
}
