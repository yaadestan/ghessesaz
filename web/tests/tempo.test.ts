import { describe, expect, it } from 'vitest'
import { pitchTrack } from '@/domain/audio/acoustics'
import { median, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { paced, stretch } from '@/domain/audio/tempo'

const tone = (length: number, hertz = 200): Samples => new Float32Array(length * RATE).map((_, i) => 0.4 * Math.sin((2 * Math.PI * hertz * i) / RATE))
/** A sentence of three vowels between short silences. */
const sentence = (): Samples => {
  const sound = new Float32Array(2 * RATE)
  for (const at of [0.1, 0.8, 1.5]) sound.set(tone(0.4), at * RATE)
  return sound
}

describe('drawing out a word', () => {
  it('can leave all but the ending of a word as it is', () => {
    const sound = tone(1)
    const { heardAt } = stretch(sound, [{ from: 0.2, to: 0.8, by: 2, ending: true }])
    expect(heardAt(0.6)).toBeCloseTo(0.6, 1)
    expect(heardAt(0.8)).toBeCloseTo(0.92, 1)
  })
  it('makes it longer by as much as was asked, at the same pitch', () => {
    const longer = paced(sentence(), [{ from: 0.75, to: 1.25, by: 1.6 }])
    expect(seconds(longer)).toBeCloseTo(2 + 0.5 * 0.6, 1)
    expect(median(pitchTrack(longer))).toBeCloseTo(200, -1)
  })
  it('leaves the rest of the sentence as it was', () => {
    const [before, after] = [sentence(), paced(sentence(), [{ from: 0.75, to: 1.25, by: 1.6 }])]
    expect(after.slice(0, 0.7 * RATE)).toEqual(before.slice(0, 0.7 * RATE))
    const power = (sound: Samples, from: number, to: number) => Math.sqrt(sound.slice(from * RATE, to * RATE).reduce((sum, x) => sum + x * x, 0) / ((to - from) * RATE))
    expect(power(after, 1.85, 2.15)).toBeCloseTo(power(before, 1.55, 1.85), 2)
  })
  it('makes no clicks', () => {
    const longer = paced(tone(1), [{ from: 0.2, to: 0.8, by: 2 }])
    const jump = (sound: Samples) => sound.slice(1, -400).reduce((most, x, i) => Math.max(most, Math.abs(x - sound[i]!)), 0)
    expect(jump(longer)).toBeLessThan(jump(tone(1)) * 1.6)
  })
  it('can say it faster, and gives the same object when there is nothing to do', () => {
    const sound = sentence()
    expect(seconds(paced(sound, [{ from: 0.75, to: 1.25, by: 0.8 }]))).toBeLessThan(1.95)
    expect(paced(sound, [{ from: 0, to: 1, by: 1 }])).toBe(sound)
  })
})
