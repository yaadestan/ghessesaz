import { expect, it } from 'vitest'
import { exportStory } from '@/application/exportStory'
import { directed } from '@/domain/casting/voiceBrief'
import { concat, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { remedy } from '@/domain/production/revision'
import { beatsOf } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { bedsOf, layersOf, leadOf, lengthOf, mix, timeline, type Track } from '@/domain/production/timeline'
import { parseScript } from '@/domain/story/scriptParser'
import { voice } from './sounds'

let id = 0
const beats = beatsOf(parseScript('راوی: سلام.\n~ 1\nگرگ: وایسا.\nگرگ (آرام): برو.', () => String(++id)))
const [first, , second, third] = beats as [{ id: string }, unknown, { id: string }, { id: string }]
const sounds = new Map([first, second, third].map((beat, i) => [beat.id, voice(1 + i, 200)]))
const clipsWith = (edits = {}) => timeline(beats, (beat) => sounds.get(beat), edits)

it('the timeline has a breath between lines, longer when the speaker changes', () => {
  expect(clipsWith().map((clip) => Number(clip.gap.toFixed(2)))).toEqual([0, 1.45, 0.4])
  expect(seconds(mix(clipsWith()))).toBeCloseTo(6 + 1.85, 1)
})

it('the studio changes the silence before a line and its loudness', () => {
  const clips = clipsWith({ [second.id]: { gap: 0.2, gain: -6 } })
  expect(clips[1]!.gap).toBe(0.2)
  expect(clips[1]!.gain / clipsWith()[1]!.gain).toBeCloseTo(0.5, 1)
  const top = (sound: Samples) => sound.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
  expect(top(mix([clips[1]!])) / top(mix([clipsWith()[1]!]))).toBeCloseTo(0.5, 1)
})

it('the exported parts joined end to end are the story, with room for the music', () => {
  const music = { name: 'm', sound: voice(1, 300), gain: 0 }
  const partsIn = (files: ReturnType<typeof exportStory>) => concat(files.flatMap((f) => ('sound' in f && f.path.startsWith('parts/') ? [f.sound] : [])))
  expect(partsIn(exportStory(clipsWith())).map((x) => x + 0)).toEqual(mix(clipsWith()).map((x) => x + 0))
  const files = exportStory(clipsWith(), { music, beds: [] })
  const bed = files.find((f) => f.path === 'background.wav') as { sound: Samples }
  const joined = partsIn(files).map((x, i) => x + bed.sound[i]!)
  const whole = mix(clipsWith(), { music, beds: [] })
  expect(joined.length).toBe(whole.length)
  expect(joined[3 * RATE]).toBeCloseTo(whole[3 * RATE]!, 4)
  expect(files.filter((f) => 'text' in f).map((f) => f.path)).toEqual(['parts.txt', 'script.txt', 'join.bat', 'join.sh'])
})

it('a background lasts until the next one, under the voices', () => {
  const scenes = beatsOf(parseScript('راوی: سلام.\n& جنگل | forest\nگرگ: وایسا.\n&\nراوی: رفت.', () => String(++id)))
  const soundOf = (beat: string) => (beat.includes('|') ? voice(2, 200) : voice(0.7, 90))
  const clips = timeline(scenes, soundOf)
  const beds = bedsOf(scenes, clips, soundOf)
  expect(beds).toMatchObject([{ label: 'جنگل', start: 2 * RATE, end: clips[1]!.start + clips[1]!.sound.length }])
  const [plain, scene] = [mix(clips), mix(clips, { beds })]
  expect(scene.length).toBe(plain.length)
  const changed = (from: number, to: number) => scene.slice(from * RATE, to * RATE).some((x, i) => x !== plain[from * RATE + i])
  expect([changed(0, 2), changed(2.1, 4), changed(4.5, 6)]).toEqual([false, true, false])
})

it('a muted track keeps its time', () => {
  const clips = timeline(beats, (beat) => sounds.get(beat), {}, { گرگ: { muted: true, gain: 3 } })
  expect(mix(clips).length).toBe(mix(clipsWith()).length)
  expect(mix(clips).slice(clips[1]!.start, clips[1]!.start + 100).every((x) => x === 0)).toBe(true)
})

it('a solo track is heard alone, and only while it is not muted', () => {
  const heard = (tracks: Record<string, Track>) => timeline(beats, (beat) => sounds.get(beat), {}, tracks).map((clip) => !clip.muted)
  expect(heard({ گرگ: { solo: true } })).toEqual([false, true, true])
  expect(heard({ گرگ: { solo: true, muted: true } })).toEqual([false, false, false])
})

it('music before and after the story is heard alone, and only touches the first and the last words', () => {
  const music = { name: 'm', sound: voice(10, 300), gain: 0 }
  const clips = clipsWith()
  const backing = { intro: music, outro: music, beds: [] }
  const spoken = lengthOf(clips) / RATE
  expect(leadOf(backing)).toBe(7.5)
  expect(lengthOf(clips, backing) / RATE).toBeCloseTo(spoken + 15, 3)
  const layers = layersOf(backing, lengthOf(clips, backing))
  expect(layers.map(({ start, end }) => [start / RATE, end / RATE].map((time) => Number(time.toFixed(1))))).toEqual([[0, 10], [Number((spoken + 5).toFixed(1)), Number((spoken + 15).toFixed(1))]])
  expect(mix(clips, backing)).toHaveLength(lengthOf(clips, backing))
  expect(leadOf({ intro: { ...music, sound: voice(1, 300) }, beds: [] })).toBe(0)
})

it('music shorter than the story is repeated without a gap', () => {
  const sound = voice(1, 300)
  const [layer] = layersOf({ music: { name: 'm', sound, gain: 0 }, beds: [] }, 10 * RATE)
  expect(layer!.sound.length).toBeLessThan(sound.length)
  expect(Math.abs(layer!.sound[0]! - layer!.sound.at(-1)!)).toBeLessThan(0.15)
})

const take = (seed: number, pace: number, pitch: number, accuracy = 1): Take =>
  ({ seed, pace, accuracy, voiceId: 'v', heard: '', hiss: false, audio: voice(0.1, 200), traits: { pitch, pitchDrift: 0, toneDrift: 0 } })

it('a complaint picks the take without that fault, or none', () => {
  const refused = take(1, 1.4, 90)
  const takes = [refused, take(2, 1.38, 86), take(3, 1, 90.5), take(4, 1, 80, 0.5)]
  expect(remedy('slow', refused, takes)?.seed).toBe(3)
  expect(remedy('high', refused, takes)?.seed).toBe(2)
  expect(remedy('low', refused, takes)).toBeUndefined()
  expect(remedy('noise', refused, takes)?.seed).toBe(3) // the one whose pace is nearer to natural
})

it('the studio actor gets the wish of the user as a tag', () => {
  expect(directed('برو.', 'neutral', ' laughs [softly] ').script).toBe('[laughs softly] برو.')
  expect(directed('برو.', 'neutral').script).toBe('برو.')
  expect(directed('برو.', 'angry').script).toMatch(/^\[furious\]/)
  expect(directed('[whispers] برو.', 'angry').script).toBe('[whispers] برو.')
})
