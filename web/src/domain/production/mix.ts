import { concat, meanSquare, percentile, levels, RATE, silence, type Samples } from '../audio/signal'
import { isSegment, type Beat } from './segment'

const LEVEL = 0.1 // RMS of the spoken parts
const PEAK = 0.89
const GAP = { sameSpeaker: 0.3, turn: 0.45 }

/** Every take gets the same loudness, measured where someone speaks, so that no character is far away. */
export function level(sound: Samples): Samples {
  const block = RATE / 20
  const loudness = levels(sound, block)
  if (!loudness.length) return sound
  const floor = percentile(loudness, 0.95) - 25
  const spoken = loudness.flatMap((db, i) => (db > floor ? [meanSquare(sound, i * block, (i + 1) * block)] : []))
  const rms = Math.sqrt(spoken.reduce((a, b) => a + b, 0) / Math.max(1, spoken.length))
  if (rms < 1e-4) return sound
  const peak = sound.reduce((top, x) => Math.max(top, Math.abs(x)), 0)
  const gain = Math.min(LEVEL / rms, PEAK / peak)
  return sound.map((x) => x * gain)
}

/** Joins the chosen takes, the pauses and the sounds of the scene. What has no sound yet is left out. */
export function mix(beats: readonly Beat[], soundOf: (id: string) => Samples | undefined): Samples {
  const parts: Samples[] = []
  let speaker: string | undefined
  for (const beat of beats) {
    if (isSegment(beat)) {
      const sound = soundOf(beat.id)
      if (!sound) continue
      if (speaker) parts.push(silence(speaker === beat.speaker ? GAP.sameSpeaker : GAP.turn))
      parts.push(level(sound))
      speaker = beat.speaker
    } else if (beat.kind === 'pause') parts.push(silence(beat.seconds))
    else {
      const sound = soundOf(beat.id)
      if (sound) parts.push(fade(level(sound.slice(0, Math.round(beat.seconds * RATE)))))
    }
  }
  return concat(parts)
}

/** A cut in a sound effect should not click. */
function fade(sound: Samples, duration = 0.3): Samples {
  const size = Math.min(sound.length / 2, duration * RATE)
  return sound.map((x, i) => x * Math.min(1, i / size, (sound.length - 1 - i) / size))
}
