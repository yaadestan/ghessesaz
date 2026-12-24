import { expect, it } from 'vitest'
import { endingOf } from '@/domain/audio/ending'
import { RATE, type Samples } from '@/domain/audio/signal'

/** A vowel at 200 Hz with one more loud place, in Hz. */
const vowel = (length: number, formant: number): Samples =>
  new Float32Array(length * RATE).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 200 * i) / RATE) + 0.1 * Math.sin((2 * Math.PI * formant * i) / RATE))
const put = (...parts: [at: number, sound: Samples][]) => {
  const sound = new Float32Array(RATE)
  for (const [at, part] of parts) sound.set(part, Math.round(at * RATE))
  return sound
}

it('is the short bright vowel, also when the word was thought to end inside the next one', () => {
  const [from, to] = endingOf(put([0.2, vowel(0.15, 1100)], [0.42, vowel(0.07, 2200)], [0.55, vowel(0.3, 1100)]), 0.1, 0.65)
  expect(from).toBeCloseTo(0.42, 1)
  expect(to).toBeCloseTo(0.49, 1)
})
it('is the end of a long sound when it follows another vowel', () => {
  const [from, to] = endingOf(put([0.2, vowel(0.3, 1100)]), 0.1, 0.5)
  expect(to).toBeCloseTo(0.5, 1)
  expect(to - from).toBeLessThan(0.1)
})
it('is somewhere at the end when nothing is heard', () => expect(endingOf(new Float32Array(RATE), 0, 0.5)[1]).toBe(0.5))
