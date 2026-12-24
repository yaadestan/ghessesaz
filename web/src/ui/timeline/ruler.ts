import { clock, fa } from '../digits'

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300] // seconds between two labels
const ROOM = 72 // pixels a label needs

export const timecode = (seconds: number) => `${clock(seconds)}٫${fa(Math.floor((seconds % 1) * 10))}`

/** The marks of the ruler, as close as their labels allow. */
export function marks(length: number, pixels: number): { at: number; label: string }[] {
  const step = STEPS.find((s) => s * pixels >= ROOM) ?? STEPS.at(-1)!
  return Array.from({ length: Math.floor(length / step) + 1 }, (_, i) => ({ at: i * step, label: step < 1 ? timecode(i * step) : clock(i * step) }))
}
