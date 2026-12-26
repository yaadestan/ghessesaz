import { describe, expect, it } from 'vitest'
import { measureVoice, toneColour } from '@/domain/audio/acoustics'
import { intoned } from '@/domain/audio/intonation'
import { concat, RATE, silence, type Samples } from '@/domain/audio/signal'
import { approach, commonPitch, polished } from '@/domain/production/polish'
import { voice } from './sounds'

const pitch = (sound: Samples) => measureVoice(sound).pitch!
/** Swings of the vocal cords in a mouth that rings at one place, wherever the pitch is. */
const mouth = (hertz: number): Samples => {
  const sound = new Float32Array(2 * RATE)
  for (let at = 100; at < sound.length; at += RATE / hertz) for (let i = 0; i < 400 && at + i < sound.length; i++) sound[Math.round(at) + i]! += 0.3 * Math.exp(-i / 60) * Math.sin((2 * Math.PI * 1200 * i) / RATE)
  return sound
}

describe('the pitch of a voice', () => {
  it('goes up and down by what was asked, in the same time', () => {
    for (const by of [-3, -1.5, 1.5, 3]) {
      const sound = intoned(voice(3, 200), by)
      expect(sound).toHaveLength(3 * RATE)
      expect(Math.abs(pitch(sound) - pitch(voice(3, 200)) - by)).toBeLessThan(0.4)
    }
  })
  it('keeps the size of the mouth', () => {
    const before = toneColour(mouth(180), [600, 1200, 2400])
    const after = toneColour(intoned(mouth(180), 3), [600, 1200, 2400])
    expect(Math.max(...after.map((x, i) => Math.abs(x - before[i]!)))).toBeLessThan(2)
  })
  it('leaves what has no tone as it is', () => {
    let random = 1
    const hush = Float32Array.from({ length: RATE }, () => ((random = (random * 16807) % 2147483647) / 2147483647 - 0.5) * 0.3)
    expect(intoned(hush, 2)).toEqual(hush)
    const sound = concat([voice(1, 200), silence(0.5)])
    expect(intoned(sound, 2).slice(-RATE / 4)).toEqual(silence(0.25))
    expect(intoned(sound, 0)).toBe(sound)
  })
})

describe('lines of one character', () => {
  const calm = voice(4, 200)
  it('come nearer to each other in pitch', () => {
    const wanted = commonPitch(calm, calm)
    const [low, high] = [voice(3, 175), voice(3, 228)]
    const heard = [low, high].map((take) => pitch(polished(take, { clip: calm, calm, pitch: wanted })))
    expect(pitch(high) - pitch(low)).toBeGreaterThan(4)
    expect(heard[1]! - heard[0]!).toBeLessThan(2.2)
    expect(heard[1]!).toBeGreaterThan(heard[0]!)
  })
  it('are lifted half as much by a mood as its clip is', () => {
    expect(commonPitch(voice(4, 252), calm)! - pitch(calm)).toBeCloseTo(2, 0)
  })
  it('are left alone when the pitch is not known or not believed', () => {
    expect(approach(voice(3, 400), pitch(calm))).toBe(0)
    expect(approach(silence(1), pitch(calm))).toBe(0)
    expect(approach(voice(3, 175), undefined)).toBe(0)
  })
})
