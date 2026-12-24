import { describe, expect, it } from 'vitest'
import { clipsOf, newProject, type Project } from '@/application/project'
import { exportStory } from '@/application/exportStory'
import { resampled } from '@/domain/audio/resample'
import { concat, RATE, type Samples } from '@/domain/audio/signal'
import { captionsOf } from '@/domain/production/captions'
import { chaptersOf } from '@/domain/production/chapters'
import { saidLines } from '@/domain/production/lines'
import { CUT_IN, moved, overlapOf } from '@/domain/production/overlap'
import { beatsOf, segmentsOf } from '@/domain/production/segment'
import { assess, OWN_VOICE } from '@/domain/production/take'
import { bedsOf, lengthOf, mix, NO_BACKING, partsOf, restsOf, timeline } from '@/domain/production/timeline'
import { change, split } from '@/domain/story/script'
import { parseScript } from '@/domain/story/scriptParser'
import type { Entry, Overlap, Speech } from '@/domain/story/story'
import { pack, unpack } from '@/infrastructure/storage/backupFile'
import { voice } from './sounds'

let id = 0
const entriesOf = (script: string) => parseScript(script, () => `e${++id}`)
const over = (entries: Entry[], line: number, overlap: Overlap) => change(entries, entries[line]!.id, { overlap })
/** Every line lasts two seconds, and is said loud. */
const loud = () => voice(2, 200).map((x) => x * 4) as Samples
const clipsFor = (entries: Entry[], sound = loud) => {
  const found = new Map<string, Samples>()
  return timeline(beatsOf(entries), (beat) => found.get(beat) ?? (found.set(beat, sound()), found.get(beat)))
}
const dialogue = () => entriesOf('گرگ: سلام پیرزن.\nپیرزن: نه!\nراوی: رفت.')

describe('lines that overlap', () => {
  const entries = dialogue()

  it('leave an old story as it was', () => {
    const clips = clipsFor(entries)
    expect(clips.map(({ overlap }) => overlap)).toEqual([undefined, undefined, undefined])
    expect(clips[1]!.start).toBe(clips[0]!.sound.length + Math.round(0.45 * RATE))
    expect(clips.every(({ gap }) => gap >= 0)).toBe(true)
  })

  it('jump in before the voice before is silent, and what follows waits for both', () => {
    const [first, second, third] = clipsFor(over(entries, 1, 0.8))
    expect(second!.onto! - second!.start).toBe(0.8 * RATE)
    expect(overlapOf(second!)).toBeCloseTo(0.8)
    expect(second!.gap).toBeLessThan(0)
    expect(third!.start).toBe(Math.max(first!.sound.length, second!.start + second!.sound.length) + Math.round(0.45 * RATE))
  })

  it('never begin before the line they go over', () => {
    const [first, second] = clipsFor(over(entries, 1, 30))
    expect(second!.start).toBe(first!.start)
  })

  it('can be said at the same time', () => {
    const clips = clipsFor(over(entries, 1, 'together'))
    expect(clips[1]!.start).toBe(clips[0]!.start)
    expect(lengthOf(clips)).toBeLessThan(lengthOf(clipsFor(entries)))
  })

  it('are never over the same voice', () => {
    const own = entriesOf('گرگ: سلام.\nگرگ (خشمگین): وایسا!')
    const [first, second] = clipsFor(over(own, 1, 1))
    expect(second!.onto).toBeUndefined()
    expect(second!.start).toBeGreaterThanOrEqual(first!.sound.length)
  })

  it('do not clip, and do not click', () => {
    for (const overlap of ['together', 1.5] as const) {
      const clips = clipsFor(over(entries, 1, overlap))
      const [first, second] = clips
      const both = new Float32Array(lengthOf(clips))
      for (const { sound, start, gain } of [first!, second!]) sound.forEach((x, i) => (both[start + i]! += x * gain))
      const shared = both.slice(second!.start, first!.sound.length)
      const peak = shared.reduce((top, x) => Math.max(top, Math.abs(x)), 0)
      expect(peak).toBeLessThanOrEqual(10 ** (-2 / 20) + 0.001)
      expect(peak).toBeGreaterThan(0.3)
      expect(Math.abs(second!.sound[0]!) + Math.abs(second!.sound.at(-1)!)).toBe(0)
    }
  })

  it('turn the interrupted voice down smoothly, and not the one that comes in', () => {
    const steady = () => new Float32Array(2 * RATE).fill(0.01)
    const plain = clipsFor(entries, steady)
    const [first, second] = clipsFor(over(entries, 1, 1), steady)
    const gain = (i: number) => first!.sound[i]! / plain[0]!.sound[i]!
    expect(gain(RATE / 2)).toBeCloseTo(1)
    expect(20 * Math.log10(gain(second!.start + RATE / 4))).toBeCloseTo(-6)
    expect(second!.sound[RATE]).toBeCloseTo(plain[1]!.sound[RATE]!)
    for (let i = 500; i < first!.sound.length - 500; i++) expect(Math.abs(gain(i) - gain(i - 1))).toBeLessThan(0.001)
  })

  it('give the same sounds again, so that nothing is worked out twice', () => {
    const sounds = new Map<string, Samples>()
    const lines = beatsOf(over(entries, 1, 1))
    const make = () => timeline(lines, (beat) => sounds.get(beat) ?? (sounds.set(beat, loud()), sounds.get(beat)))
    expect(make()[0]!.sound).toBe(make()[0]!.sound)
  })

  it('keep captions, chapters, rests and backgrounds in order', () => {
    const scene = entriesOf('& باران\nگرگ: سلام پیرزن.\nپیرزن: نه!\nراوی: رفت.')
    const clips = clipsFor(over(scene, 2, 'together'))
    const captions = captionsOf(saidLines(clips, NO_BACKING))
    expect(captions.map(({ from }) => from)).toEqual([...captions.map(({ from }) => from)].sort((a, b) => a - b))
    const length = lengthOf(clips) / RATE
    const chapters = chaptersOf(clips, NO_BACKING, { [clips[0]!.id]: { chapter: 'یک' }, [clips[1]!.id]: { chapter: 'دو' } }, length, 'قصه')
    expect(chapters).toEqual([{ title: 'دو', from: 0, to: length }])
    for (const [from, to] of restsOf(clips)) expect(clips.every(({ start, sound }) => (start + sound.length) / RATE <= from + 1e-9 || start / RATE >= to - 1e-9)).toBe(true)
    expect(bedsOf(beatsOf(scene), clips, () => voice(1, 90))[0]!.end).toBe(clips.at(-1)!.start + clips.at(-1)!.sound.length)
  })

  it('are exported on tracks of their own that play together as the story sounds', () => {
    const clips = clipsFor(over(entries, 1, 1))
    const parts = partsOf(clips)
    expect(parts.map(({ track }) => track)).toEqual([0, 1, 0])
    const whole = mix(clips)
    const joined = new Float32Array(whole.length)
    for (const track of [0, 1]) concat(parts.filter((part) => part.track === track).map(({ sound }) => sound)).forEach((x, i) => (joined[i]! += x))
    for (let i = 0; i < whole.length; i += 101) expect(joined[i]).toBeCloseTo(whole[i]!, 5)
    const files = exportStory(clips)
    const text = (path: string) => (files.find((file) => file.path === path) as { text: string }).text
    expect(text('parts2.txt')).toBe("file 'parts/002.wav'\n")
    expect(text('join.sh')).toContain('-i parts2.txt -filter_complex "[0][1]amix=inputs=2')
  })

  it('come from moving a clip past the one before, and go by moving it back', () => {
    const [, second] = clipsFor(entries)
    expect(moved(second!, -0.2)).toEqual({ overlap: undefined, gap: 0.25 })
    expect(moved(second!, -0.47)).toEqual({ overlap: undefined, gap: 0 })
    const jumped = moved(second!, -1.5)
    expect(jumped.overlap).toBeGreaterThan(0.5)
    const [, jumping] = clipsFor(change(entries, entries[1]!.id, { overlap: jumped.overlap! }))
    expect(jumping!.start).toBeCloseTo(second!.start - 1.5 * RATE, -3)
    expect(moved(jumping!, 0.1).overlap).toBeCloseTo((jumped.overlap as number) - 0.1)
    expect(moved(jumping!, 3)).toEqual({ overlap: undefined, gap: 0 })
    expect(moved(clipsFor(entries)[0]!, -1)).toEqual({ overlap: undefined, gap: 0 })
  })

  it('stay with their line through other words and a backup, and not with a piece cut from it', () => {
    let lines = over(dialogue(), 1, CUT_IN)
    const second = lines[1]!.id
    lines = change(lines, second, { text: 'نه، نیا تو!' })
    expect((lines[1] as Speech).overlap).toBe(CUT_IN)
    expect(segmentsOf(lines)[1]!.overlap).toBe(CUT_IN)
    expect(segmentsOf(over(lines, 1, 'together'))[1]!.id).toBe(segmentsOf(lines)[1]!.id) // no take becomes stale
    const halves = split(lines, second, 3, 'new')
    expect([(halves[1] as Speech).overlap, (halves[2] as Speech).overlap]).toEqual([CUT_IN, undefined])
  })

  it('are in a story that was saved and brought back', async () => {
    const lines = over(dialogue(), 1, 'together')
    const takes = Object.fromEntries(segmentsOf(lines).map((segment) => [segment.id, [assess(segment.text, voice(2, 200), segment.text, 1, OWN_VOICE)]]))
    const project: Project = { ...newProject('p'), entries: lines, takes }
    const back = unpack(new Uint8Array(await pack(project).arrayBuffer()), 'q').project
    expect(clipsOf(back).map(({ overlap }) => overlap)).toEqual([undefined, 'together', undefined])
  })
})

it('a sound at twice the rate is the same wave, also in pieces', () => {
  const wave = (rate: number, length: number) => Float32Array.from({ length }, (_, i) => Math.sin((2 * Math.PI * 3000 * i) / rate))
  const doubled = resampled(wave(RATE, 4800), 0.5)
  const exact = wave(2 * RATE, 9600)
  for (let i = 100; i < 9500; i += 7) expect(doubled[i]).toBeCloseTo(exact[i]!, 2)
  expect(concat([resampled(wave(RATE, 4800), 0.5, 0, 500), resampled(wave(RATE, 4800), 0.5, 500, 9600)])).toEqual(doubled)
})
