import { RATE, type Samples } from '../audio/signal'
import { add, band, dice, empty, finished, noise, room, shaped } from './tools'

/** Sounds of the scene that can be made out of noise and tones, without a model and without a network. */

type Make = (seconds: number, chance: () => number) => Samples
const TURN = 2 * Math.PI
const dies = (after: number) => (time: number) => Math.exp(-time / after)
/** Slow, uneven movement between 0 and 1. */
const drift = (chance: () => number, speed: number) => {
  const [a, b, c] = [chance() * 9, chance() * 9, chance() * 9]
  return (time: number) => 0.5 + 0.28 * Math.sin(time * speed + a) + 0.15 * Math.sin(time * speed * 2.3 + b) + 0.07 * Math.sin(time * speed * 5.1 + c)
}
const tone = (seconds: number, hertz: (time: number) => number, gain: (time: number) => number): Samples => {
  let phase = 0
  return empty(seconds).map((_, i) => {
    phase += (TURN * hertz(i / RATE)) / RATE
    return Math.sin(phase) * gain(i / RATE)
  })
}
const thud = (chance: () => number, hertz: number, hard: number): Samples => {
  const sound = tone(0.25, (time) => hertz * (1 + 0.6 * Math.exp(-time / 0.012)), dies(0.045))
  add(sound, shaped(band(noise(0.06, chance), hertz * 7, 0.8), dies(0.01)), 0, hard)
  return sound
}
/** The same small sound again and again, with uneven time and loudness. */
const often = (seconds: number, chance: () => number, aSecond: number, one: () => Samples, gain = () => 0.3 + 0.7 * chance()) => {
  const sound = empty(seconds)
  for (let at = 0; at < seconds; at += (-Math.log(1 - chance() * 0.999) / aSecond)) add(sound, one(), at, gain())
  return sound
}
const at = (seconds: number, times: readonly number[], one: () => Samples) => {
  const sound = empty(seconds)
  for (const time of times) if (time < seconds) add(sound, one(), time)
  return sound
}
const sum = (...parts: readonly (readonly [Samples, number])[]) => {
  const sound = parts[0]![0].map(() => 0)
  for (const [part, gain] of parts) add(sound, part, 0, gain)
  return sound
}
const steps = (seconds: number, every: number, first = 0.05) => Array.from({ length: Math.max(1, Math.floor((seconds - first) / every)) }, (_, i) => first + i * every)

const MAKERS = {
  rain: (s, c) => sum([band(noise(s, c), 5200, 1.2, 'band'), 0.5], [band(noise(s, c), 900, 1, 'low'), 0.12], [often(s, c, 45, () => shaped(band(noise(0.02, c), 1800 + 3500 * c(), 0.25), dies(0.004))), 1.1]),
  wind: (s, c) => { const gust = drift(c, 0.7); return shaped(band(noise(s, c), (time) => 220 + 620 * gust(time), 0.22), (time) => 0.25 + gust(time) ** 2) },
  sea: (s, c) => { const long = 6.5 + c() * 2; const wave = (time: number) => Math.max(0, Math.sin((TURN * time) / long)) ** 1.6; return shaped(band(noise(s, c), (time) => 350 + 2600 * wave(time), 1.1, 'low'), (time) => 0.16 + wave(time)) },
  stream: (s, c) => sum([band(noise(s, c), 1400, 0.9), 0.22], [often(s, c, 26, () => { const hz = 450 + 900 * c(); return tone(0.09, (time) => hz * (1 + 5 * time), dies(0.022)) }), 0.35]),
  fire: (s, c) => sum([band(noise(s, c), 300, 1, 'low'), 0.5], [often(s, c, 9, () => shaped(band(noise(0.03, c), 1500 + 4000 * c(), 0.5), dies(0.004)), () => c() ** 3 * 3), 1]),
  night: (s, c) => { const cricket = (hz: number, every: number) => at(s, steps(s, every, c() * 0.4), () => at(0.2, [0, 0.045, 0.09], () => tone(0.035, () => hz, (time) => Math.sin((Math.PI * time) / 0.035)))); return sum([cricket(4300, 0.62), 0.4], [cricket(4750, 0.83), 0.2], [band(noise(s, c), 400, 1, 'low'), 0.1]) },
  knock: (s, c) => room(at(s, [0.05, 0.3, 0.55], () => thud(c, 170 + 25 * c(), 0.9)), 0.15, 0.3),
  steps: (s, c) => at(s, steps(s, 0.52), () => sum([thud(c, 85 + 15 * c(), 0.3), 0.7], [shaped(band(noise(0.25, c), 1100, 0.9), (time) => Math.exp(-(((time - 0.05) / 0.03) ** 2))), 0.35])),
  clock: (s, c) => { let tick = 0; return at(s, steps(s, 0.5), () => shaped(band(noise(0.05, c), tick++ % 2 ? 2300 : 3100, 0.12), dies(0.007))) },
  heart: (s, c) => at(s, steps(s, 0.95).flatMap((time) => [time, time + 0.28]), () => thud(c, 52, 0.05)),
  whoosh: (s, c) => shaped(band(noise(s, c), (time) => 300 + 2600 * Math.sin((Math.PI * time) / s) ** 2, 0.4), (time) => Math.sin((Math.PI * time) / s) ** 3),
  sparkle: (s, c) => room(at(s, Array.from({ length: Math.round(s * 11) }, (_, i) => (i / 11) * 0.8), () => { const hz = 1500 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.floor(c() * 8)]! / 12); return tone(0.6, () => hz, (time) => 0.4 * Math.exp(-time / 0.16)) }), 0.3, 1.4),
  boing: (s) => tone(s, (time) => 170 + 130 * Math.sin(TURN * 11 * time * Math.exp(-time * 0.7)) * Math.exp(-time * 2.2) + 90 * time, dies(0.32)),
  pop: (s) => shaped(tone(s, (time) => 380 + 2600 * Math.min(time, 0.06) * 6, () => 1), dies(0.028)),
  slide: (s) => tone(s, (time) => 420 * 2 ** ((1.6 * time) / s), (time) => Math.min(1, time * 30)),
  bell: (s) => sum(...([[1, 1, 1.4], [2, 0.6, 0.9], [2.4, 0.5, 0.7], [3, 0.35, 0.5], [4.5, 0.25, 0.3]] as const).map(([ratio, gain, decay]) => [tone(s, () => 660 * ratio, dies(decay)), gain] as const)),
} satisfies Record<string, Make>
export type Foley = keyof typeof MAKERS

/** Their names, whether they go on under a scene, and the usual length in seconds. */
export const FOLEY: Record<Foley, readonly [name: string, goesOn: boolean, seconds: number]> = {
  rain: ['باران', true, 20], wind: ['باد', true, 20], sea: ['موج دریا', true, 24], stream: ['جوی آب', true, 20], fire: ['آتش', true, 20], night: ['شب و جیرجیرک', true, 20],
  knock: ['در زدن', false, 1.2], steps: ['قدم زدن', false, 3], clock: ['تیک‌تاک ساعت', false, 4], heart: ['تپش قلب', false, 4], bell: ['زنگ', false, 2.5],
  whoosh: ['ووش', false, 0.8], sparkle: ['جادو', false, 1.8], boing: ['بوینگ', false, 1], pop: ['پاپ', false, 0.3], slide: ['سوت بالارونده', false, 0.8],
}

export function foley(id: Foley, seconds: number, seed: number): Samples {
  const goesOn = FOLEY[id][1]
  return finished((MAKERS[id] as Make)(seconds, dice(seed)), 0.004, goesOn ? 0.01 : Math.min(0.08, seconds / 4))
}
