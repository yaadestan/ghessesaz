import { describe, expect, it } from 'vitest'
import { equalised, highPassed } from '@/domain/audio/filters'
import { decibels, meanSquare, RATE, type Samples } from '@/domain/audio/signal'
import { isStranger } from '@/domain/casting/voiceSample'
import { evened, matching, polished } from '@/domain/production/polish'
import { toneColour } from '@/domain/audio/acoustics'
import { breaths, easySpeed } from '@/domain/production/shaping'
import { naturalSeconds } from '@/domain/production/take'
import { concat, silence } from '@/domain/audio/signal'
import { voice } from './sounds'

const tone = (hertz: number, length = 1, loud = 0.3): Samples => Float32Array.from({ length: length * RATE }, (_, i) => loud * Math.sin((2 * Math.PI * hertz * i) / RATE))
const level = (sound: Samples) => decibels(meanSquare(sound, sound.length / 4, (sound.length * 3) / 4))
const change = (before: Samples, after: Samples) => level(after) - level(before)

describe('filters', () => {
  it('rumble goes and voices stay', () => {
    expect(change(tone(20), highPassed(tone(20), 65))).toBeLessThan(-18)
    expect(change(tone(150), highPassed(tone(150), 65))).toBeGreaterThan(-0.5)
  })
  it('changes the wanted bands only, and moves nothing in time', () => {
    const bands = [300, 1200, 4500]
    const filter = (sound: Samples) => equalised(sound, bands, [0, 6, -6])
    expect(change(tone(300), filter(tone(300)))).toBeCloseTo(0, 0)
    expect(change(tone(1200), filter(tone(1200)))).toBeCloseTo(6, 0)
    expect(change(tone(4500), filter(tone(4500)))).toBeCloseTo(-6, 0)
    const same = equalised(voice(2, 200), bands, [0, 0, 0])
    const original = voice(2, 200)
    expect(same).toHaveLength(original.length)
    expect(Math.max(...same.map((x, i) => Math.abs(x - original[i]!)))).toBeLessThan(1e-3)
  })
})

describe('the studio work on a take', () => {
  // With some breath, as real voices have it: every band has something in it.
  let random = 1
  const breath = () => ((random = (random * 16807) % 2147483647) / 2147483647 - 0.5) * 0.05
  const calm = voice(4, 200).map((x) => x + breath())
  const dull = equalised(calm, [300, 1200, 4500], [2, 0, -4])
  const distance = (a: Samples, b: Samples) => toneColour(a).reduce((sum, x, i) => sum + Math.abs(x - toneColour(b)[i]!), 0)
  it('brings a dull take to the colour of the calm clip', () => {
    expect(distance(polished(dull, { clip: dull, calm }), polished(calm.slice(), { clip: calm, calm }))).toBeLessThan(distance(dull, calm) / 3)
    expect(matching(calm, { clip: calm, calm }).every((gain) => Math.abs(gain) < 1e-9)).toBe(true)
  })
  it('never bends a voice further than a studio would', () => {
    const other = equalised(calm, [300, 1200, 4500], [-20, 0, 20])
    expect(Math.max(...matching(calm, { clip: calm, calm: other }).map(Math.abs))).toBeLessThanOrEqual(5)
  })
  it('brings loud syllables nearer to quiet ones', () => {
    const sound = Float32Array.from([...tone(300, 1, 0.5), ...tone(300, 1, 0.1)])
    const gap = (x: Samples) => level(x.slice(0, RATE)) - level(x.slice(RATE))
    expect(gap(evened(sound))).toBeLessThan(gap(sound) - 3)
  })
  it('gives the same object again, and starts and ends without a click', () => {
    const sound = polished(calm)
    expect(polished(calm)).toBe(sound)
    expect(Math.abs(sound[0]!) + Math.abs(sound.at(-1)!)).toBe(0)
  })
})

it('a clip far from the calm one is probably somebody else', () => {
  expect(isStranger({ audio: voice(3, 220) }, voice(3, 200))).toBe(false)
  expect(isStranger({ audio: voice(3, 330) }, voice(3, 200))).toBe(true)
})

describe('the pace of a line', () => {
  const text = 'یکی بود یکی نبود توی یه ده کوچیک یه پیرزن بود' // 11 words
  it('is brought down to what can be followed, more for whoever tells the story', () => {
    const natural = naturalSeconds(text)
    expect(easySpeed(text, silence(natural), true)).toBeCloseTo(1 / 1.12, 2)
    expect(easySpeed(text, silence(natural * 0.93), false)).toBeCloseTo(0.93, 2)
    expect(easySpeed(text, silence(natural), false)).toBe(1)
  })
  it('is never drawn out so far that it sounds artificial', () => expect(easySpeed(text, silence(1.5), true)).toBe(0.88))
  it('is told by the letters: short words are not said fast because there are many', () => {
    expect(easySpeed('یکی بود یکی نبود.', silence(1.6), true)).toBe(1) // 150 words a minute
  })
  it('is left alone when it is calm, or only a call', () => {
    expect(easySpeed(text, silence(8), true)).toBe(1)
    expect(easySpeed('آخ جون!', silence(0.3), true)).toBe(1)
  })
})

it('everybody comes a little towards the others, and stays who they are', () => {
  const [one, other] = [voice(4, 200), equalised(voice(4, 200), [300, 1200, 4500], [4, 0, -4])]
  const alone = matching(one, { clip: one, calm: one })
  const together = matching(one, { clip: one, calm: one, cast: [one, other] })
  expect(alone.every((gain) => Math.abs(gain) < 1e-9)).toBe(true)
  expect(together[1]).toBeGreaterThan(0.3)
  expect(Math.max(...together.map(Math.abs))).toBeLessThan(3)
})

it('a line rests between its sentences, and not at its ends', () => {
  const tone = Float32Array.from({ length: 24_000 }, (_, i) => 0.2 * Math.sin(i / 20 + 1))
  const line = concat([silence(0.2), tone, silence(0.11), tone, silence(0.2)])
  const [rest, ...others] = breaths(line, true)
  expect(others).toEqual([])
  expect(rest!.from).toBeCloseTo(1.255, 2)
  expect(rest!.silence).toBeCloseTo(0.34, 2)
  expect(breaths(concat([tone, silence(0.6), tone]), true)).toEqual([])
})
