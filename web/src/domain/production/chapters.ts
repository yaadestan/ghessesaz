import { RATE } from '../audio/signal'
import { leadOf, type Backing, type Clip, type Edit } from './timeline'

export interface Chapter {
  title: string
  /** Seconds of the finished story. */
  from: number
  to: number
}

/** The chapters that the user named; what comes before the first one gets the name of the story. */
export function chaptersOf(clips: readonly Clip[], backing: Backing, edits: Readonly<Record<string, Edit>>, length: number, title: string): Chapter[] {
  const starts = clips.flatMap((clip) => {
    const name = edits[clip.id]?.chapter
    return name ? [{ title: name, from: clip === clips[0] ? 0 : clip.start / RATE + leadOf(backing) }] : []
  })
  if (!starts.length) return []
  const all = starts[0]!.from > 0 ? [{ title, from: 0 }, ...starts] : starts
  // Two that begin at the same time are one: the later name.
  return all.map((chapter, i) => ({ ...chapter, to: all[i + 1]?.from ?? length })).filter(({ from, to }) => to > from)
}
