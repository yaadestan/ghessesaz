import { expect, it } from 'vitest'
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
