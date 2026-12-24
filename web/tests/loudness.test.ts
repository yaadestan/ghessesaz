import { expect, it } from 'vitest'
import { limitedTo, lufs, mastered } from '@/domain/audio/loudness'
import { concat, RATE, silence, type Samples } from '@/domain/audio/signal'
import { voice } from './sounds'

const tone = (frequency: number, amplitude: number, duration = 3): Samples => Float32Array.from({ length: duration * RATE }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE))
const top = (sound: Samples) => sound.reduce((a, b) => Math.max(a, Math.abs(b)), 0)

it('the standard tone has the standard loudness', () => {
  expect(lufs(tone(997, 1))).toBeCloseTo(0, 1) // -3.01 from one speaker, 0 from both
  expect(lufs(tone(997, 0.1))).toBeCloseTo(-20, 1)
  expect(lufs(silence(3))).toBe(-Infinity)
})

it('silence between sentences does not make a story quieter', () => {
  expect(lufs(concat([tone(997, 0.1), silence(20), tone(997, 0.1)]))).toBeCloseTo(-20, 0)
})

it('deep tones count less than those of a voice', () => {
  expect(lufs(tone(40, 0.1))).toBeLessThan(lufs(tone(1000, 0.1)) - 3)
})

it('a finished story has the wanted loudness and its peaks stay under the limit', () => {
  const quiet = voice(4, 200).map((x) => x * 0.2)
  const loud = mastered(quiet, -16)
  expect(lufs(loud)).toBeCloseTo(-16, 0)
  expect(top(loud)).toBeLessThanOrEqual(10 ** (-1.5 / 20) + 1e-3)
})

it('the limiter changes only the moments around a peak', () => {
  const sound = tone(300, 0.3)
  sound[RATE] = 1.4
  const held = limitedTo(sound, -1.5)
  expect(top(held)).toBeLessThanOrEqual(10 ** (-1.5 / 20) + 1e-3)
  expect(held[RATE / 2]).toBe(sound[RATE / 2])
  expect(limitedTo(tone(300, 0.3), -1.5)).toEqual(tone(300, 0.3))
})
