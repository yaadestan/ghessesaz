import { describe, expect, it } from 'vitest'
import { edited, withNoise, withShortSilences } from '@/application/editSound'
import { concat, levels, meanSquare, RATE, seconds, silence, type Samples } from '@/domain/audio/signal'
import { treated } from '@/domain/production/effects'
import { voice } from './sounds'

let seed = 1
const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const noise = (duration: number, loud: number): Samples => Float32Array.from({ length: duration * RATE }, () => (chance() * 2 - 1) * loud)
const sum = (a: Samples, b: Samples) => a.map((x, i) => x + (b[i] ?? 0))
const db = (sound: Samples, from: number, to: number) => 10 * Math.log10(meanSquare(sound, from * RATE, to * RATE) + 1e-12)
const tone = (frequency: number, loud: number, duration: number): Samples => Float32Array.from({ length: duration * RATE }, (_, i) => loud * Math.sin((2 * Math.PI * frequency * i) / RATE))

describe('cleaning a recording', () => {
  it('a noise that was pointed at goes, and the voice stays', () => {
    const recording = sum(concat([silence(1), voice(2, 200), silence(1)]), noise(4, 0.02))
    const made = { key: 'a', audio: recording }
    const edit = withNoise({}, edited(made), 0.1, 0.9)
    expect(edit.effects).toMatchObject({ clean: 0.8, noise: { take: 'a' } })
    const clean = treated(recording, edit.effects)
    expect(db(clean, 0.1, 0.9)).toBeLessThan(db(recording, 0.1, 0.9) - 8)
    expect(Math.abs(db(clean, 1.2, 2.8) - db(recording, 1.2, 2.8))).toBeLessThan(1)
    // In another take the same place is something else.
    expect(edited({ key: 'b', audio: recording }, edit).sound).toEqual(edited({ key: 'b', audio: recording }, { effects: { clean: 0.8 } }).sound)
  })

  it('a sharp «س» gets softer, a vowel does not', () => {
    const [sharp, vowel] = [tone(6500, 0.2, 1), voice(1, 200)]
    expect(db(treated(sharp, { hiss: 1 }), 0.3, 0.9)).toBeLessThan(db(sharp, 0.3, 0.9) - 6)
    expect(db(treated(vowel, { hiss: 1 }), 0.3, 0.9)).toBeCloseTo(db(vowel, 0.3, 0.9), 0)
  })

  it('a click goes, and the wave around it stays', () => {
    const plain = tone(200, 0.2, 1)
    const clicked = plain.slice()
    clicked[RATE / 2] = 0.9
    const mended = treated(clicked, { clicks: 0.5 })
    expect(Math.abs(mended[RATE / 2]!)).toBeLessThan(0.3)
    expect(db(mended, 0.6, 0.9)).toBeCloseTo(db(plain, 0.6, 0.9), 0)
  })

  it('a deep puff goes', () => {
    expect(db(treated(tone(25, 0.4, 1), { clicks: 1 }), 0.4, 0.9)).toBeLessThan(-20)
  })

  it('long silences get short, breaths between words stay', () => {
    const audio = concat([voice(1, 200), silence(1.5), voice(1, 200), silence(0.1), voice(1, 200)])
    const made = { key: 'a', audio }
    const edit = withShortSilences({}, edited(made), 0.3)
    expect(edit.splices).toHaveLength(1)
    const short = edited(made, edit).sound
    expect(seconds(audio) - seconds(short)).toBeCloseTo(1.2, 0)
    const quiet = levels(short, RATE / 10).map((level) => (level < -60 ? '-' : 'v')).join('')
    expect(quiet).not.toContain('-----')
  })
})
