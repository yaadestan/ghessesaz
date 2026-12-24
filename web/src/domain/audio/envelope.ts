import { RATE, type Samples } from './signal'

const COLUMNS_A_SECOND = 40
const MOST = 6000

const drawn = new WeakMap<Samples, number[]>()

/** The loudest sample of each short stretch, for drawing; worked out once for each sound. */
export function envelope(sound: Samples): number[] {
  const known = drawn.get(sound)
  if (known) return known
  const columns = Math.max(2, Math.min(MOST, Math.ceil((sound.length / RATE) * COLUMNS_A_SECOND)))
  const size = sound.length / columns
  const result = Array.from({ length: columns }, (_, column) => {
    let top = 0
    for (let i = Math.floor(column * size); i < (column + 1) * size && i < sound.length; i++) top = Math.max(top, Math.abs(sound[i]!))
    return top
  })
  drawn.set(sound, result)
  return result
}
