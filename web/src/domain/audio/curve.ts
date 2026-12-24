/** Loudness that changes in time: at a time in seconds, louder or quieter in dB. */
export interface CurvePoint {
  at: number
  gain: number
}
/** The least and the most that a curve reaches, in dB; the least is silence. */
export const REACH = { least: -36, most: 12 }
const EDGE = 0.03 // seconds in which a raised part goes over into its neighbours

const within = (gain: number) => Math.max(REACH.least, Math.min(REACH.most, gain))
/** As a factor. The lowest place of a curve is silence, not only quiet. */
export const factorOf = (decibels: number) => (decibels <= REACH.least ? 0 : 10 ** (decibels / 20))

/** A smooth line through all points that never swings beyond them (Fritsch and Carlson); level before the first and after the last. */
export function curveThrough(points: readonly CurvePoint[]): (time: number) => number {
  const known = points.toSorted((a, b) => a.at - b.at).filter((point, i, all) => i === all.length - 1 || all[i + 1]!.at - point.at > 1e-6)
  if (!known.length) return () => 0
  const slopes = known.slice(1).map((point, i) => (point.gain - known[i]!.gain) / (point.at - known[i]!.at))
  const tangents = known.map((_, i) => {
    const [before, after] = [slopes[i - 1], slopes[i]]
    if (before === undefined || after === undefined || before * after <= 0) return 0
    return (2 * before * after) / (before + after)
  })
  return (time) => {
    const next = known.findIndex(({ at }) => at > time)
    if (next <= 0) return next ? known.at(-1)!.gain : known[0]!.gain
    const [a, b] = [known[next - 1]!, known[next]!]
    const size = b.at - a.at
    const t = (time - a.at) / size
    return a.gain * (1 + 2 * t) * (1 - t) ** 2 + tangents[next - 1]! * size * t * (1 - t) ** 2 + b.gain * t * t * (3 - 2 * t) + tangents[next]! * size * t * t * (t - 1)
  }
}

/** The same curve with one part of it louder or quieter. */
export function raised(points: readonly CurvePoint[], from: number, to: number, by: number): CurvePoint[] {
  const before = curveThrough(points)
  const edge = Math.min(EDGE, (to - from) / 4)
  const inside = points.filter(({ at }) => at > from + edge && at < to - edge)
  const outside = points.filter(({ at }) => at < from || at > to)
  const lift = ({ at, gain }: CurvePoint) => ({ at, gain: within(gain + by) })
  const at = (time: number) => ({ at: time, gain: before(time) })
  return [...outside, at(from), lift(at(from + edge)), ...inside.map(lift), lift(at(to - edge)), at(to)].toSorted((a, b) => a.at - b.at)
}
