import type { Gender } from '../casting/gender'
import type { SampleSource } from '../casting/voiceSample'
import { foldName } from '../text/persian'
import type { Asset } from './asset'
import { suits, type VoiceCard } from './voiceCard'

/** What a voice of the library says about the character that it belongs to. */
export interface Role {
  /** The same for all clips of one voice. */
  id: string
  name: string
  source: SampleSource
  /** The character's voice in ElevenLabs, for moods that are still to be made. */
  voice?: { id: string; description: string }
  card?: VoiceCard
  /** Another version of a clip, that was not the best one. */
  spare?: true
}

/** A character with its best clips, one for each mood, for use in any story. */
export interface Actor {
  id: string
  name: string
  clips: Asset[]
  voice?: Role['voice']
  card?: VoiceCard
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
      card: own[0]!.actor!.card,
      voice: own.find(({ actor }) => actor!.voice)?.actor!.voice,
      at: own[0]!.addedAt,
    }))
    .filter((actor) => actor.clips.some(({ mood }) => mood === 'neutral'))
}

/** The kept characters that suit this one, the best first: the same name, then its role, then its gender. */
export function suitable(actors: readonly Actor[], character: string, gender?: Gender): Actor[] {
  const rank = ({ name, card }: Actor) => (foldName(name) === foldName(character) ? 3 : card ? suits(card, character, gender) : 0)
  return actors.filter((actor) => rank(actor) > 0).toSorted((a, b) => rank(b) - rank(a))
}
