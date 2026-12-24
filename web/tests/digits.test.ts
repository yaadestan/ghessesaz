import { expect, it } from 'vitest'
import { exact, numberIn } from '@/ui/digits'

it('reads a number however it was written', () => {
  expect([numberIn('۱٫۲۵'), numberIn('1.25'), numberIn('١,٢٥'), numberIn('۰/۵ ثانیه')]).toEqual([1.25, 1.25, 1.25, 0.5])
  expect([numberIn(''), numberIn('زیاد'), numberIn('1.2.3')]).toEqual([undefined, undefined, undefined])
  expect(numberIn(exact(0.35))).toBe(0.35)
})
