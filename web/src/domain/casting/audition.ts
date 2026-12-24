import { concat, levels, percentile, RATE, type Samples } from '../audio/signal'
import { similarity } from '../text/persian'
import type { Mood } from '../story/mood'
import { readable, type Direction } from './voiceBrief'

/** What a new voice says when it is offered: a line in every mood that its character needs, so that the clips can be cut from it. */
export interface AuditionLine {
  mood: Mood
  script: string
}

/** A voice designer takes between 100 and 1000 characters, and charges them once for all the voices that it offers. */
const LEAST = 100
const MOST = 1000
const BETWEEN = '\n\n'
export const auditionText = (lines: readonly AuditionLine[]) => lines.map(({ script }) => script).join(BETWEEN)

/** The wanted moods as far as there is room, and others when the text would be too short to judge a voice by. */
export function auditionLines(wanted: readonly Mood[], briefOf: (mood: Mood) => Direction): AuditionLine[] {
  const lines: AuditionLine[] = []
  for (const mood of new Set<Mood>(['neutral', ...wanted, 'soft', 'happy'])) {
    if (!wanted.includes(mood) && mood !== 'neutral' && auditionText(lines).length >= LEAST) continue
    const more = [...lines, { mood, script: briefOf(mood).script }]
    if (auditionText(more).length <= MOST) lines.push(more.at(-1)!)
  }
  return lines
}

const BLOCK = RATE / 50
const QUIET = 32 // dB under the loud parts
const PAUSE = 0.16 // seconds
const PIECES = 24

/** The recording in pieces, cut in the middle of its pauses. Together they are the whole again. */
export function atPauses(sound: Samples): Samples[] {
  const level = levels(sound, BLOCK)
  if (!level.length) return [sound]
  const limit = percentile(level, 0.95) - QUIET
  const pauses: { middle: number; length: number }[] = []
  for (let i = 0; i < level.length; i++) {
    if (level[i]! >= limit) continue
    const from = i
    while (i < level.length && level[i]! < limit) i++
    if (from > 0 && i < level.length && (i - from) * BLOCK >= PAUSE * RATE) pauses.push({ middle: Math.round(((from + i) / 2) * BLOCK), length: i - from })
  }
  const cuts = pauses.sort((a, b) => b.length - a.length).slice(0, PIECES - 1).map(({ middle }) => middle).sort((a, b) => a - b)
  return [...cuts, sound.length].map((to, i) => sound.slice(i ? cuts[i - 1] : 0, to))
}

/** Which pieces belong to which line, by what was heard in them: the division in which all lines are most like their text. */
export function divide(lines: readonly AuditionLine[], heard: readonly string[]): { from: number; to: number }[] {
  const wanted = lines.map(({ script }) => readable(script))
  // best[to]: the first lines said by the pieces before `to`, and where each line ends.
  let best: { score: number; ends: number[] }[] = heard.concat('').map((_, to) => ({ score: to ? -Infinity : 0, ends: [] }))
  for (const text of wanted) {
    best = best.map((_, to) => {
      let found: { score: number; ends: number[] } = { score: -Infinity, ends: [] }
      for (let from = 0; from <= to; from++) {
        const before = best[from]!
        if (before.score === -Infinity) continue
        const score = before.score + (from === to ? 0 : similarity(text, heard.slice(from, to).join(' ')))
        if (score > found.score) found = { score, ends: [...before.ends, to] }
      }
      return found
    })
  }
  const { ends } = best.at(-1)!
  return ends.map((to, i) => ({ from: i ? ends[i - 1]! : 0, to }))
}

export const joined = (pieces: readonly Samples[], { from, to }: { from: number; to: number }) => concat(pieces.slice(from, to))
