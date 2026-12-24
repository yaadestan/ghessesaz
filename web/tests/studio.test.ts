import { expect, it } from 'vitest'
import { exportStory } from '@/application/exportStory'
import { directed } from '@/domain/casting/voiceBrief'
import { concat, RATE, seconds, type Samples } from '@/domain/audio/signal'
import { remedy } from '@/domain/production/revision'
import { beatsOf } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { mix, timeline } from '@/domain/production/timeline'
import { parseScript } from '@/domain/story/scriptParser'
import { voice } from './sounds'

let id = 0
const beats = beatsOf(parseScript('راوی: سلام.\n~ 1\nگرگ: وایسا.\nگرگ (آرام): برو.', () => String(++id)))
const [first, , second, third] = beats as [{ id: string }, unknown, { id: string }, { id: string }]
const sounds = new Map([first, second, third].map((beat, i) => [beat.id, voice(1 + i, 200)]))
const clipsWith = (edits = {}) => timeline(beats, (beat) => sounds.get(beat), edits)

it('the timeline has a breath between lines, longer when the speaker changes', () => {
  expect(clipsWith().map((clip) => Number(clip.gap.toFixed(2)))).toEqual([0, 1.45, 0.3])
  expect(seconds(mix(clipsWith()))).toBeCloseTo(6 + 1.75, 1)
})

it('the studio changes the silence before a line and its loudness', () => {
  const clips = clipsWith({ [second.id]: { gap: 0.2, gain: -6 } })
  expect(clips[1]!.gap).toBe(0.2)
  const top = (sound: Samples) => sound.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
  expect(top(clips[1]!.sound) / top(clipsWith()[1]!.sound)).toBeCloseTo(0.5, 1)
})

it('the exported parts joined end to end are the story, with room for the music', () => {
  const music = { name: 'm', sound: voice(1, 300), gain: 0 }
  const partsIn = (files: ReturnType<typeof exportStory>) => concat(files.flatMap((f) => ('sound' in f && f.path.startsWith('parts/') ? [f.sound] : [])))
  expect(partsIn(exportStory(clipsWith()))).toEqual(mix(clipsWith()))
  const files = exportStory(clipsWith(), music)
  const bed = files.find((f) => f.path === 'music.wav') as { sound: Samples }
  const joined = partsIn(files).map((x, i) => x + bed.sound[i]!)
  const whole = mix(clipsWith(), music)
  expect(joined.length).toBe(whole.length)
  expect(joined[3 * RATE]).toBeCloseTo(whole[3 * RATE]!, 4)
  expect(files.filter((f) => 'text' in f).map((f) => f.path)).toEqual(['parts.txt', 'script.txt', 'join.bat', 'join.sh'])
})

const take = (seed: number, pace: number, pitch: number, accuracy = 1): Take =>
  ({ seed, pace, accuracy, voiceId: 'v', heard: '', hiss: false, audio: voice(0.1, 200), traits: { pitch, pitchDrift: 0, toneDrift: 0 } })

it('a complaint picks the take without that fault, or none', () => {
  const refused = take(1, 1.4, 90)
  const takes = [refused, take(2, 1.38, 86), take(3, 1, 90.5), take(4, 1, 80, 0.5)]
  expect(remedy('slow', refused, takes)?.seed).toBe(3)
  expect(remedy('high', refused, takes)?.seed).toBe(2)
  expect(remedy('low', refused, takes)).toBeUndefined()
  expect(remedy('noise', refused, takes)?.seed).toBe(3)
})

it('the studio actor gets the wish of the user as a tag', () => {
  expect(directed('برو.', 'neutral', ' laughs [softly] ').script).toBe('[laughs softly] برو.')
  expect(directed('برو.', 'neutral').script).toBe('برو.')
})
