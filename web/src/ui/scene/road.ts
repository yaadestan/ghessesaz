/** The road of the scene: `t` runs from 0 (right, the start) to 1 (left, the end); heights are percentages of the scene. */
export const roadHeight = (t: number) => 63 + 4.5 * Math.sin(t * 9.4 + 0.6)

const POINTS = 60
const line = Array.from({ length: POINTS + 1 }, (_, i) => {
  const t = i / POINTS
  return `${(100 * (1 - t)).toFixed(2)} ${roadHeight(t).toFixed(2)}`
}).join(' L')

export const ROAD_LINE = `M${line}`
export const GROUND = `${ROAD_LINE} L0 100 L100 100 Z`

/** Where the four steps stand along the road. */
export const STOPS = [0.13, 0.38, 0.62, 0.87] as const
