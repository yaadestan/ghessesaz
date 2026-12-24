import { fft, RATE, type Samples } from './signal'

/** Takes away what is lower than `hertz`: steps, wind and hum. */
export function highPassed(sound: Samples, hertz: number): Samples {
  const turn = (2 * Math.PI * hertz) / RATE
  const slope = Math.sin(turn) / Math.SQRT2
  const a0 = 1 + slope
  const [b, a1, a2] = [(1 + Math.cos(turn)) / 2 / a0, (-2 * Math.cos(turn)) / a0, (1 - slope) / a0]
  const result = new Float32Array(sound.length)
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  for (let i = 0; i < sound.length; i++) {
    const x = sound[i]!
    const y = b * (x - 2 * x1 + x2) - a1 * y1 - a2 * y2
    ;[x2, x1, y2, y1] = [x1, x, y1, y]
    result[i] = y
  }
  return result
}

const SIZE = 4096
const TAPS = 511
const STEP = SIZE - TAPS + 1

/** The gain at a frequency, straight on a musical scale between the bands. */
function gainAt(hertz: number, bands: readonly number[], gains: readonly number[]): number {
  const next = bands.findIndex((band) => band >= hertz)
  if (next < 0) return gains.at(-1)!
  if (next === 0) return gains[0]!
  const share = Math.log(hertz / bands[next - 1]!) / Math.log(bands[next]! / bands[next - 1]!)
  return gains[next - 1]! + (gains[next]! - gains[next - 1]!) * share
}

/** Louder or quieter by `gains` in dB around the frequencies in `bands`. Nothing moves in time. */
export function equalised(sound: Samples, bands: readonly number[], gains: readonly number[]): Samples {
  // The wanted curve as an echo without phase, short enough to be soft, and then its spectrum.
  const re = Float64Array.from({ length: SIZE }, (_, i) => 10 ** (gainAt((Math.min(i, SIZE - i) * RATE) / SIZE, bands, gains) / 20))
  const im = new Float64Array(SIZE)
  fft(re, im)
  const middle = (TAPS - 1) / 2
  const curveRe = new Float64Array(SIZE)
  const curveIm = new Float64Array(SIZE)
  for (let i = 0; i < TAPS; i++) curveRe[i] = (re[(i - middle + SIZE) % SIZE]! / SIZE) * (0.5 + 0.5 * Math.cos((Math.PI * (i - middle)) / (middle + 1)))
  fft(curveRe, curveIm)
  const result = new Float32Array(sound.length)
  for (let start = 0; start < sound.length; start += STEP) {
    re.fill(0)
    im.fill(0)
    re.set(sound.subarray(start, start + STEP))
    fft(re, im)
    // Conjugated before the second transform, which then goes backwards.
    for (let i = 0; i < SIZE; i++) {
      const [r, m] = [re[i]!, im[i]!]
      re[i] = r * curveRe[i]! - m * curveIm[i]!
      im[i] = -(r * curveIm[i]! + m * curveRe[i]!)
    }
    fft(re, im)
    for (let i = Math.max(0, middle - start); i < SIZE && start + i - middle < sound.length; i++) result[start + i - middle]! += re[i]! / SIZE
  }
  return result
}
