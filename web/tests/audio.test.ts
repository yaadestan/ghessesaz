import { describe, expect, it } from 'vitest'
import { hisses, hertz, measureVoice, noiseFloor } from '@/domain/audio/acoustics'
import { concat, seconds, silence, trim } from '@/domain/audio/signal'
import { cutReference, problemsOf } from '@/domain/casting/voiceSample'
import { fromInt16, toInt16, wav } from '@/infrastructure/audio/codec'
import { to16k } from '@/infrastructure/recognition/resample'
import { hiss, voice } from './sounds'

describe('measuring a voice', () => {
  it.each([110, 220, 380])('hears a pitch of %d Hz', (pitch) => {
    expect(hertz(measureVoice(voice(3, pitch)).pitch!)).toBeCloseTo(pitch, -1)
  })

  it('hears a pitch that wanders', () => {
    expect(measureVoice(voice(3, 200)).pitchDrift).toBeLessThan(0.5)
    expect(measureVoice(voice(3, (t) => (t < 1.5 ? 200 : 300))).pitchDrift).toBeGreaterThan(5)
  })

  it('notices seconds of hiss after the speech, not speech itself', () => {
    expect(hisses(voice(4, 200))).toBe(false)
    expect(hisses(concat([voice(2, 200), hiss(2)]))).toBe(true)
  })
})

describe('a reference clip', () => {
  it('is cut in a silence before the fifth second', () => {
    const clip = cutReference(concat([silence(1), voice(4, 200), silence(0.3), voice(4, 200)]))
    expect(seconds(clip)).toBeGreaterThan(3.4)
    expect(seconds(clip)).toBeLessThan(4.4)
  })

  it('is refused when it is short or noisy', () => {
    const noise = hiss(4, 0.08)
    expect(problemsOf(voice(4, 200))).toEqual([])
    expect(problemsOf(voice(1.5, 200))).toContain('short')
    expect(problemsOf(voice(4, 200).map((x, i) => x + noise[i]!))).toContain('noisy')
    expect(noiseFloor(voice(4, 200))).toBeLessThan(-40)
  })
})

it('trims the silence at both ends', () => {
  expect(seconds(trim(concat([silence(1), voice(2, 200), silence(1)])))).toBeCloseTo(2, 0)
})

it('keeps the sound through 16-bit storage and resampling', () => {
  const sound = voice(1, 200)
  expect(Math.max(...fromInt16(toInt16(sound)).map((x, i) => Math.abs(x - sound[i]!)))).toBeLessThan(1e-4)
  const low = to16k(sound)
  expect(low.length).toBe(16000)
  expect(low[4000]).toBeCloseTo(sound[6000]!, 1)
  expect(wav(sound).size).toBe(44 + 2 * sound.length)
})
