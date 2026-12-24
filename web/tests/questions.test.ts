import { expect, it } from 'vitest'
import { RATE } from '@/domain/audio/signal'
import { assess } from '@/domain/production/take'
import { unasked } from '@/domain/text/questions'

it('counts the questions that were said as plain sentences', () => {
  const text = 'اول آویزون کنیم. کمکم می‌کنی؟'
  expect(unasked(text, 'اول آویزون کنیم. کمکم می‌کنی؟')).toBe(0)
  expect(unasked(text, 'اول آویزون کنیم. کمکم می‌کنی.')).toBe(1)
  expect(unasked(text, 'اول آویزون کنیم کمکم میکنی')).toBe(1)
  expect(unasked('می‌کنی؟ آره، می‌کنی.', 'می‌کنی. آره می‌کنی؟')).toBe(0) // which one it was cannot be told
})
it('leaves out what was not heard at all, and texts without a question', () => {
  expect(unasked('پس کیک من کو؟', 'پس کیک منکو.')).toBe(0)
  expect(unasked('چه ربات بامزه‌ای!', 'چه ربات بامزه‌ای؟')).toBe(0)
})
it('does not call counting slow', () => {
  const take = assess('یک، دو، سه، چهار، پنج…', new Float32Array(5.4 * RATE), 'یک دو سه چهار پنج', 1, 'v')
  expect(take.pace).toBeLessThan(2.2)
})
