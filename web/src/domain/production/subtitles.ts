import { saidLines } from './lines'
import { NO_BACKING, type Backing, type Clip } from './timeline'

const two = (value: number, size = 2) => String(Math.floor(value)).padStart(size, '0')
function stamp(seconds: number): string {
  const all = Math.round(seconds * 1000)
  return `${two(all / 3_600_000)}:${two((all / 60_000) % 60)}:${two((all / 1000) % 60)},${two(all % 1000, 3)}`
}

/** What is said and when, as an SRT file. */
export const subtitles = (clips: readonly Clip[], backing: Backing = NO_BACKING): string =>
  saidLines(clips, backing)
    .map(({ speaker, text, from, to }, i) => `${i + 1}\n${stamp(from)} --> ${stamp(to)}\n${speaker}: ${text}\n`)
    .join('\n')
