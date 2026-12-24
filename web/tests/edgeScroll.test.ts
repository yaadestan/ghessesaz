import { expect, it } from 'vitest'
import { edgeSpeed } from '@/ui/timeline/edgeScroll'

it('moves the view only near its ends, and faster the further something is pulled', () => {
  expect(edgeSpeed(500, 100, 1100)).toBe(0)
  expect(edgeSpeed(1080, 100, 1100)).toBeGreaterThan(0)
  expect(edgeSpeed(1200, 100, 1100)).toBeGreaterThan(edgeSpeed(1080, 100, 1100))
  expect(edgeSpeed(110, 100, 1100)).toBeLessThan(0)
})
