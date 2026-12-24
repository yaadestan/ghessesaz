import { describe, expect, it } from 'vitest'
import { RATE, seconds, type Samples } from '@/domain/audio/signal'
import { shape } from '@/domain/production/shaping'

/** Every sample says when it was made. */
const clock = (length: number): Samples => new Float32Array(length * RATE).map((_, i) => 0.5 + i / RATE / 100)
const told = (x: number) => (x - 0.5) * 100

describe('changing the inside of a sound', () => {
  it('leaves it alone when nothing is wanted', () => {
    const sound = clock(1)
    expect(shape(sound, {}).sound).toBe(sound)
  })
  it('takes a part out and lets a silence in', () => {
    const { sound, sourceAt } = shape(clock(3), { splices: [{ from: 1, to: 1.5, silence: 0.2 }, { from: 2, to: 2, silence: 1 }] })
    expect(seconds(sound)).toBeCloseTo(3 - 0.5 + 0.2 + 1, 3)
    expect(sound[Math.round(1.1 * RATE)]).toBe(0)
    expect(told(sound[Math.round(1.4 * RATE)]!)).toBeCloseTo(1.7, 1)
    for (const time of [0.5, 1.4, 3]) expect(told(sound[Math.round(time * RATE)]!)).toBeCloseTo(sourceAt(time), 1)
    expect(sourceAt(1.1)).toBeCloseTo(1, 2) // in the silence: where it stopped
  })
  it('knows the way back when the whole is faster', () => {
    const { sound, sourceAt } = shape(clock(4), { speed: 1.25, splices: [{ from: 2, to: 2, silence: 0.5 }] })
    expect(seconds(sound)).toBeCloseTo(4 / 1.25 + 0.5, 1)
    expect(sourceAt(1)).toBeCloseTo(1.25, 1)
    expect(sourceAt(2.6)).toBeCloseTo((2.6 - 0.5) * 1.25, 1)
  })
})
