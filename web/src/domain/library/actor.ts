import type { SampleSource } from '../casting/voiceSample'
import type { Asset } from './asset'

/** What a voice of the library says about the character that it belongs to. */
export interface Role {
  /** The same for all clips of one voice. */
  id: string
  name: string
  source: SampleSource
  /** The character's voice in ElevenLabs, for moods that are still to be made. */
  voice?: { id: string; description: string }
  /** Another version of a clip, that was not the best one. */
  spare?: true
}

/** A character with its best clips, one for each mood, for use in any story. */
export interface Actor {
  id: string
  name: string
  clips: Asset[]
  voice?: Role['voice']
  /** When it was last added to. */
  at: number
}

const newestFirst = (a: Asset, b: Asset) => b.addedAt - a.addedAt

/** The kept characters that can speak, newest first: the last clip of a mood counts, and a spare one never does. */
export function actorsOf(assets: readonly Asset[]): Actor[] {
  const clips = assets.filter(({ actor, mood }) => actor && !actor.spare && mood).sort(newestFirst)
  return [...Map.groupBy(clips, ({ actor }) => actor!.id)]
    .map(([id, own]) => ({
      id,
      name: own[0]!.actor!.name,
      clips: [...new Map(own.toReversed().map((clip) => [clip.mood, clip])).values()],
      voice: own.find(({ actor }) => actor!.voice)?.actor!.voice,
      at: own[0]!.addedAt,
    }))
    .filter((actor) => actor.clips.some(({ mood }) => mood === 'neutral'))
}
