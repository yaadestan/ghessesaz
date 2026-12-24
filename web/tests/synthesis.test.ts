import { expect, it } from 'vitest'
import { seconds, type Samples } from '@/domain/audio/signal'
import { FEELINGS, INSTRUMENTS, PARTS, type Feeling, type Instrument, type Part } from '@/domain/library/soundBrief'
import { compose } from '@/domain/synthesis/composer'
import { FOLEY, foley, type Foley } from '@/domain/synthesis/foley'

const peak = (sound: Samples) => sound.reduce((top, x) => Math.max(top, Math.abs(x)), 0)
const keys = <T extends string>(record: Record<T, unknown>) => Object.keys(record) as T[]

it('every instrument plays every feeling: a sound of the wanted length that is neither silent nor broken', () => {
  for (const [i, instrument] of keys<Instrument>(INSTRUMENTS).entries()) {
    const feeling = keys<Feeling>(FEELINGS)[i]!
    const part = keys<Part>(PARTS)[i % 3]!
    const sound = compose({ part, feeling, instrument, seconds: 12, seed: 3 })
    expect(Math.abs(seconds(sound) - 12)).toBeLessThan(0.1)
    expect(sound.every(Number.isFinite)).toBe(true)
    expect(peak(sound)).toBeCloseTo(0.8, 1)
  }
})

it('a seed gives the same piece again, and another seed another piece', () => {
  const piece = (seed: number) => compose({ part: 'intro', feeling: 'calm', instrument: 'box', seconds: 8, seed })
  expect(piece(1)).toEqual(piece(1))
  expect(piece(1)).not.toEqual(piece(2))
})

it('every sound of the scene can be made', () => {
  for (const id of keys<Foley>(FOLEY)) {
    const sound = foley(id, FOLEY[id][2], 5)
    expect(seconds(sound)).toBeCloseTo(FOLEY[id][2], 2)
    expect(sound.every(Number.isFinite), id).toBe(true)
    expect(peak(sound), id).toBeGreaterThan(0.6)
  }
  const slide = foley('slide', 0.8, 1)
  const crossings = (part: Samples) => part.reduce((sum, x, i) => sum + Number(i > 0 && x > 0 !== part[i - 1]! > 0), 0)
  expect(crossings(slide.slice(slide.length / 2))).toBeGreaterThan(1.4 * crossings(slide.slice(0, slide.length / 2)))
})
