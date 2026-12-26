import { defineStore } from 'pinia'
import type { Placement } from '@/domain/production/overlap'
import type { Clip, Edit, Score, Track } from '@/domain/production/timeline'
import type { RestStyle } from '@/domain/prosody/style'
import * as script from '@/domain/story/script'
import { useStory } from './story'

/** What the timeline changes. */
export const useStudio = defineStore('studio', () => {
  const story = useStory()
  const { change } = story
  /** The entry a clip begins with; music has none. */
  const entryOf = (id: string) => story.segments.find((segment) => segment.id === id)?.lineIds[0] ?? id
  return {
    /** When a clip begins: after a silence, or over the one before it. */
    place({ id, entry }: Pick<Clip, 'id' | 'entry'>, { overlap, gap }: Placement) {
      const { edits, entries } = story.project
      return change({ entries: script.change(entries, entry, { overlap }), ...(gap !== undefined && { edits: { ...edits, [id]: { ...edits[id], gap } } }) })
    },
    edit: (id: string, edit: Edit) => change({ edits: { ...story.project.edits, [id]: { ...story.project.edits[id], ...edit } } }),
    /** Back to the usual breath and loudness; how fast words are said is not a matter of the place. */
    reset: (id: string) => change({ edits: { ...story.project.edits, [id]: { paces: story.project.edits[id]?.paces, rests: story.project.edits[id]?.rests, chapter: story.project.edits[id]?.chapter } }, entries: script.change(story.project.entries, entryOf(id), { overlap: undefined }) }),
    /** How fast a character reads everything. What was cut off at the ends stays cut off. */
    setSpeed(name: string, speed?: number) {
      const by = (story.project.tracks[name]?.speed ?? 1) / (speed ?? 1)
      const own = new Set(story.segments.filter(({ speaker }) => speaker === name).map(({ id }) => id))
      const edits = Object.fromEntries(Object.entries(story.project.edits).map(([id, edit]) => [id, edit.cut && own.has(id) ? { ...edit, cut: [edit.cut[0] * by, edit.cut[1] * by] as const } : edit]))
      return change({ edits, tracks: { ...story.project.tracks, [name]: { ...story.project.tracks[name], speed } } })
    },
    /** How much one line rests; without a style, as the whole story. */
    setRests: (id: string, rests?: RestStyle) => change({ edits: { ...story.project.edits, [id]: { ...story.project.edits[id], rests } } }),
    setTrack: (name: string, track: Track) => change({ tracks: { ...story.project.tracks, [name]: { ...story.project.tracks[name], ...track } } }),
    /** The same music, louder or quieter. */
    musicGain(score: Score, gain: number) {
      const music = story.project[score]
      return music && change({ [score]: { ...music, gain } })
    },
  }
})
