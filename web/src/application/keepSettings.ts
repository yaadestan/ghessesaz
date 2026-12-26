import { segmentsOf, type Segment } from '@/domain/production/segment'
import type { Edit } from '@/domain/production/timeline'
import { renameCharacter, type Entry } from '@/domain/story/story'
import type { Project } from './project'

/** What belongs to one sound and means nothing for another one. */
const ofItsSound = ({ cut: _, paces: _1, splices: _2, curve: _3, ...place }: Edit): Edit => place

/**
 * The settings of the story for other lines. A segment is known by its words, so with new words it is another one; its chapter, its silence
 * and its loudness belong to its place in the story and go on with it.
 */
export function settingsFor({ entries, edits, wishes }: Pick<Project, 'entries' | 'edits' | 'wishes'>, now: readonly Entry[]): Pick<Project, 'edits' | 'wishes'> {
  const before = segmentsOf(entries)
  const known = new Set(before.map(({ id }) => id))
  const byStart = new Map(before.map((segment) => [segment.lineIds[0]!, segment.id]))
  const [newEdits, newWishes] = [{ ...edits }, { ...wishes }]
  for (const { id, lineIds } of segmentsOf(now)) {
    if (known.has(id)) continue
    const was = lineIds.flatMap((line) => byStart.get(line) ?? [])[0]
    if (!was) continue
    const place = edits[was] && ofItsSound(edits[was])
    if (place && Object.keys(place).length) newEdits[id] ??= place
    if (wishes[was]) newWishes[id] ??= wishes[was]
  }
  return { edits: newEdits, wishes: newWishes }
}

/** The segments of a character before and after it gets another name: they say the same, so their takes and all that was set for them are the same. */
export function renamedSegments(entries: readonly Entry[], from: string, to: string): (readonly [before: Segment, after: Segment])[] {
  const after = new Map(segmentsOf(renameCharacter(entries, from, to)).map((segment) => [segment.lineIds.join(), segment]))
  return segmentsOf(entries).flatMap((segment) => {
    const same = segment.speaker === from ? after.get(segment.lineIds.join()) : undefined
    return same ? [[segment, same] as const] : []
  })
}
