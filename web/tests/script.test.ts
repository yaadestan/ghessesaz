import { expect, it } from 'vitest'
import { subtitles } from '@/domain/production/subtitles'
import { beatsOf } from '@/domain/production/segment'
import { timeline } from '@/domain/production/timeline'
import { addLine, mark } from '@/domain/story/markup'
import { carve, insertAfter, move, reply, shift, split } from '@/domain/story/script'
import { parseScript } from '@/domain/story/scriptParser'
import { isSpeech, type Entry } from '@/domain/story/story'
import { voice } from './sounds'

let id = 0
const script = parseScript('راوی: یک.\nگرگ: دو. سه.\nپیرزن: چهار.', () => `e${id++}`)
const words = (entries: readonly Entry[]) => entries.map((entry) => (isSpeech(entry) ? entry.text : entry.kind)).join('|')

it('lines are put in, moved and split without changing the old script', () => {
  expect(words(insertAfter(script, 'e0', { kind: 'pause', id: 'p', seconds: 1 }))).toBe('یک.|pause|دو. سه.|چهار.')
  expect(words(insertAfter(script, undefined, { kind: 'pause', id: 'p', seconds: 1 }))).toBe('pause|یک.|دو. سه.|چهار.')
  expect(words(move(script, 'e2', 'e0'))).toBe('چهار.|یک.|دو. سه.')
  expect(words(move(script, 'e0', undefined))).toBe('دو. سه.|چهار.|یک.')
  expect(words(shift(script, 'e0', 1))).toBe('دو. سه.|یک.|چهار.')
  expect(words(shift(script, 'e0', -1))).toBe(words(script))
  const cut = split(script, 'e1', 4, 'new')
  expect(words(cut)).toBe('یک.|دو.|سه.|چهار.')
  expect(cut[2]).toMatchObject({ speaker: 'گرگ', id: 'new' })
  expect(words(split(script, 'e1', 0, 'new'))).toBe(words(script))
  expect(words(script)).toBe('یک.|دو. سه.|چهار.')
})

it('a new line is given to the one who is likely to answer', () => {
  expect(reply(script, 'e2', 'n').speaker).toBe('گرگ')
  expect(reply(script, undefined, 'n').speaker).toBe('راوی')
})

it('the subtitles say who speaks and when', () => {
  const clips = timeline(beatsOf(script), () => voice(1.5, 200))
  expect(subtitles(clips).split('\n').slice(0, 7)).toEqual(['1', '00:00:00,000 --> 00:00:01,500', 'راوی: یک.', '', '2', '00:00:01,950 --> 00:00:03,450', 'گرگ: دو. سه.'])
})

it('part of a line gets another mood or speaker', () => {
  const cut = carve(script, 'e1', 0, 3, { mood: 'angry' }, ['a', 'b'])
  expect(words(cut)).toBe('یک.|دو.|سه.|چهار.')
  expect(cut.map((entry) => isSpeech(entry) && entry.mood)).toEqual(['neutral', 'angry', 'neutral', 'neutral'])
  expect(new Set(cut.map((entry) => entry.id)).size).toBe(4)
  expect(carve(script, 'e1', 0, 7, { speaker: 'شیر' }, ['a', 'b'])[1]).toMatchObject({ id: 'e1', speaker: 'شیر', text: 'دو. سه.' })
})

it('the written story is marked without knowing the marks', () => {
  const at = (text: string, part: string) => ({ text, from: text.indexOf(part), to: text.indexOf(part) + part.length })
  expect(mark(at('گرگ: وایسا!\nپیرزن: کمک!', 'کمک!'), { mood: 'afraid' }).text).toBe('گرگ: وایسا!\nپیرزن (ترسیده): کمک!')
  expect(mark(at('پیرزن (ترسیده): کمک!', 'پیرزن (ترسیده): کمک!'), { mood: 'neutral' }).text).toBe('پیرزن: کمک!')
  expect(mark({ text: 'یک روز.', from: 2, to: 2 }, { speaker: 'گرگ' }).text).toBe('گرگ: یک روز.')
  expect(mark(at('گرگ گریه کرد. وای من! و رفت.', 'وای من!'), { speaker: 'گرگ', mood: 'sad' }).text).toBe('گرگ گریه کرد.\nگرگ (غمگین): وای من!\nو رفت.')
  expect(addLine({ text: 'یک\nدو', from: 1, to: 1 }, '~ 1').text).toBe('یک\n~ 1\nدو')
})
