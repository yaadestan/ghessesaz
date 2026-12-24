import { describe, expect, it } from 'vitest'
import { curveOf, edited, turnedRound, withMovedPoint, withPoint, withRaised, withSilence, withoutPoint, type Made } from '@/application/editSound'
import { curveThrough, factorOf, raised, REACH } from '@/domain/audio/curve'
import { meanSquare, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { PRESETS, treated } from '@/domain/production/effects'
import type { Edit } from '@/domain/production/timeline'
import { hiss, voice } from './sounds'

const loudness = (sound: Samples, from = 0, to = seconds(sound)) => 10 * Math.log10(meanSquare(sound, Math.round(from * RATE), Math.round(to * RATE)) + 1e-12)
const tone = (hz: number, length = 1): Samples => new Float32Array(length * RATE).map((_, i) => 0.2 * Math.sin((2 * Math.PI * hz * i) / RATE))
/** Crossings of zero in a second, halved: the frequency of a pure tone. */
const pitchOf = (sound: Samples) => {
  const middle = sound.slice(RATE / 4, (RATE * 3) / 4)
  return middle.reduce((sum, x, i) => sum + (i && x >= 0 !== middle[i - 1]! >= 0 ? 1 : 0), 0)
}

describe('a curve', () => {
  it('goes through its points, smoothly and never beyond them', () => {
    const at = curveThrough([{ at: 3, gain: 0 }, { at: 1, gain: -10 }, { at: 2, gain: 6 }])
    expect([0, 1, 2, 3, 9].map(at)).toEqual([-10, -10, 6, 0, 0])
    for (let t = 0; t < 4; t += 0.01) expect(at(t)).toSatisfy((db: number) => db >= -10.0001 && db <= 6.0001)
    expect(curveThrough([])(1)).toBe(0)
  })
  it('is silent at its lowest place', () => expect([factorOf(REACH.least), factorOf(0)]).toEqual([0, 1]))
  it('is raised in one part only', () => {
    const at = curveThrough(raised([{ at: 0, gain: -3 }], 1, 2, 6))
    expect([0.5, 1.5, 2.5].map((t) => Math.round(at(t)))).toEqual([-3, 3, -3])
  })
})

describe('an edited sound', () => {
  const made: Made = { key: 'a', audio: voice(2, 200) }
  const plain = edited(made)
  it('has the loudness of the curve, and keeps it', () => {
    const louder = edited(made, withRaised({}, plain, 1, 2, -12))
    expect(loudness(louder.sound, 0.1, 0.9)).toBeCloseTo(loudness(plain.sound, 0.1, 0.9), 1)
    expect(loudness(louder.sound, 1.1, 1.9) - loudness(plain.sound, 1.1, 1.9)).toBeCloseTo(-12, 0)
  })
  it('keeps its points at the same words when it is slower, cut or spliced', () => {
    let edit: Edit = { ...withPoint({}, plain, { at: 1.5, gain: -6 }), speed: 0.8, cut: [0.25, 0] }
    expect(curveOf(edit, edited(made, edit))[0]!.at).toBeCloseTo(1.5 / 0.8 - 0.25, 1)
    edit = { ...withPoint({}, plain, { at: 1.5, gain: -6 }), ...withSilence({}, plain, 0.5, 0.5, 1) }
    expect(curveOf(edit, edited(made, edit))[0]!.at).toBeCloseTo(2.5, 1)
    edit = { ...edit, ...withMovedPoint(edit, edited(made, edit), 0, { at: 3, gain: 2 }) }
    expect(curveOf(edit, edited(made, edit))[0]).toEqual({ at: expect.closeTo(3, 1), gain: 2 })
    expect(withoutPoint(edit, edited(made, edit), 0).curve).toEqual([])
  })
  it('leaves the changes of another take alone', () => {
    const edit = withPoint({}, plain, { at: 1, gain: -36 })
    expect(edited({ ...made, key: 'b' }, edit).sound).toEqual(plain.sound)
    expect(withPoint(edit, { ...plain, key: 'b' }, { at: 1, gain: 3 }).curve).toHaveLength(2)
  })
  it('takes its points along when it is turned round, and back', () => {
    const edit = withPoint({}, plain, { at: 0.5, gain: -6 })
    const back = { ...edit, ...turnedRound(edit, made) }
    expect(curveOf(back, edited(made, back))[0]!.at).toBeCloseTo(1.5, 2)
    expect({ ...back, ...turnedRound(back, made) }.curve![0]!.at).toBeCloseTo(0.5, 5)
  })
  it('is the same object for the same changes', () => {
    const edit = withPoint({}, plain, { at: 1, gain: -6 })
    expect(edited(made, edit).sound).toBe(edited(made, structuredClone(edit)).sound)
  })
})

describe('effects', () => {
  it('change nothing when none is set', () => expect(treated(tone(200), {})).toEqual(tone(200)))
  it.each([12, -5, 7])('move the pitch by %i semitones in the same time', (pitch) => {
    const result = treated(tone(300), { pitch })
    expect(result.length).toBe(RATE)
    expect(pitchOf(result) / (300 * 2 ** (pitch / 12))).toBeCloseTo(1, 1)
  })
  it('make low, middle and high tones louder or quieter', () => {
    const change = (hz: number, effects: object) => loudness(treated(tone(hz), effects), 0.3, 0.9) - loudness(tone(hz), 0.3, 0.9)
    expect(change(80, { bass: 8 })).toBeCloseTo(8, 0)
    expect(change(5000, { bass: 8 })).toBeCloseTo(0, 0)
    expect(change(1300, { middle: -6 })).toBeCloseTo(-6, 0)
    expect(change(9000, { treble: 6 })).toBeCloseTo(6, 0)
    expect(change(100, { treble: 6 })).toBeCloseTo(0, 0)
  })
  it('take noise away and leave the voice', () => {
    const noisy = hiss(3, 0.02)
    const spoken = voice(1, 200)
    spoken.forEach((x, i) => (noisy[RATE + i]! += x))
    const clean = treated(noisy, { clean: 1 })
    expect(loudness(clean, 0.2, 0.8) - loudness(noisy, 0.2, 0.8)).toBeLessThan(-10)
    expect(Math.abs(loudness(clean, 1.2, 1.8) - loudness(noisy, 1.2, 1.8))).toBeLessThan(2)
  })
  it('bring quiet and loud nearer to each other', () => {
    const both = tone(300, 2).map((x, i) => (i < RATE ? x * 0.1 : x))
    const gap = (sound: Samples) => loudness(sound, 1.3, 1.9) - loudness(sound, 0.3, 0.9)
    expect(gap(treated(both, { even: 1 }))).toBeLessThan(gap(both) - 6)
  })
  it('ring on after the end, and turn a sound round', () => {
    expect(seconds(treated(tone(200), { echo: 0.5 }))).toBeGreaterThan(1.5)
    expect(treated(treated(voice(1, 200), { reversed: true }), { reversed: true })).toEqual(voice(1, 200))
  })
  it.each(PRESETS)('$name stays a sound', ({ effects }) => {
    const result = treated(voice(1, 200), effects)
    expect(result.every(Number.isFinite)).toBe(true)
    expect(loudness(result, 0, 1)).toBeGreaterThan(-45)
    expect(result.reduce((top, x) => Math.max(top, Math.abs(x)), 0)).toBeLessThan(3)
  })
})
