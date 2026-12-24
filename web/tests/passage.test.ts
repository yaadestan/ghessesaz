import { expect, it } from 'vitest'
import { passageOf, type HeardWord } from '@/domain/text/passage'

const heard: HeardWord[] = ['یه', 'پیرزن', 'مهربون', 'میرفت', 'خونه', 'ی', 'دخترش.'].map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 }))

it('some words of a sentence are found in its sound', () => {
  expect(passageOf('یه', 'پیرزن', 'مهربون می‌رفت خونه‌ی دخترش.', heard, 3)).toEqual([0.4, 0.8])
  expect(passageOf('یه پیرزن مهربون می‌رفت', 'خونه‌ی', 'دخترش.', heard, 3)?.map((x) => Number(x.toFixed(1)))).toEqual([1.6, 2.4])
  expect(passageOf('یه پیرزن مهربون می‌رفت خونه‌ی', 'دخترش.', '', heard, 3)?.map((x) => Number(x.toFixed(1)))).toEqual([2.4, 3])
})

it('a word that was heard differently is still in its place, and nothing is found where nothing was heard', () => {
  const other = heard.map((word) => (word.text === 'پیرزن' ? { ...word, text: 'پیزن' } : word))
  expect(passageOf('یه', 'پیرزن', 'مهربون می‌رفت خونه‌ی دخترش.', other, 3)).toEqual([0.4, 0.8])
  expect(passageOf('', 'سلام', '', [], 1)).toBeUndefined()
  expect(passageOf('سلام', '…', '', heard, 1)).toBeUndefined()
})
