import { expect, it } from 'vitest'
import { heardText } from '@/application/dictionary'
import { segmentsOf } from '@/domain/production/segment'
import * as script from '@/domain/story/script'
import type { Speech } from '@/domain/story/story'
import { movedSpots, respell } from '@/domain/text/lexicon'

const text = 'شیر توی تور شکارچی‌ها افتاد. تور پاره نشد.'
const said = [{ word: 'تور', nth: 0, use: 'تورِ' }]
const line = (by: Partial<Speech> = {}): Speech => ({ kind: 'speech', id: 'a', speaker: 'راوی', mood: 'neutral', certain: true, text, said, ...by })

it('one word gets its own sound in one place, and the same word elsewhere does not change', () => {
  expect(respell(text, [], said)).toBe('شیر توی تورِ شکارچی‌ها افتاد. تور پاره نشد.')
  expect(respell(text, [{ word: 'تور', use: 'تُور' }], said)).toBe('شیر توی تورِ شکارچی‌ها افتاد. تُور پاره نشد.')
  expect(respell(text, [], [...said, { word: 'تور', nth: 1, use: '/tur/' }])).toBe('شیر توی تورِ شکارچی‌ها افتاد. /tur/ پاره نشد.')
  expect(heardText(text, [], [{ word: 'تور', nth: 0, use: '/ture/' }])).toBe(text)
})

it('the place is kept when the line is edited, cut in two or joined to others', () => {
  expect(movedSpots(text, `یه تور بود. ${text}`, said)).toEqual([{ ...said[0], nth: 1 }])
  expect(movedSpots(text, text.replace('تور شکارچی', 'دام شکارچی'), said)).toEqual([])
  const halves = script.split([line({ said: [{ word: 'تور', nth: 1, use: 'x' }] })], 'a', text.indexOf('.') + 1, 'b') as Speech[]
  expect(halves.map((half) => half.said)).toEqual([[], [{ word: 'تور', nth: 0, use: 'x' }]])
  const [segment] = segmentsOf([line({ said: undefined }), line({ id: 'b' })])
  expect(segment!.said).toEqual([{ ...said[0], nth: 2 }])
  expect(script.change([line()], 'a', { mood: 'sad' })[0]).toMatchObject({ said })
})
