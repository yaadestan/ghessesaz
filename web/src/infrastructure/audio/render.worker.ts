import { exportStory } from '@/application/exportStory'
import { mastered } from '@/domain/audio/loudness'
import { mix, together, type Backing, type Clip } from '@/domain/production/timeline'
import { assess } from '@/domain/production/take'
import { follow, type Recipe } from '@/domain/synthesis/recipe'
import { serve } from '../workerRpc'
import { archive } from './archive'
import { mp3, wav } from './codec'
import { m4b } from './m4b'
import { id3, type Tags } from './tags'

/** What is done to the mix for a file that is listened to. */
export interface Ending {
  /** In LUFS; nothing leaves the loudness as it is. */
  loudness?: number
  tags: Tags
}
const finished = (clips: readonly Clip[], backing: Backing, { loudness }: Ending) => (loudness === undefined ? mix(clips, backing) : mastered(together(clips, backing), loudness))

/** Heavy work on sounds, so that the page never stands still. */
serve({
  mp3: async (onProgress, clips: Clip[], backing: Backing, ending: Ending) => new Blob([id3(ending.tags), mp3(finished(clips, backing, ending), (share) => onProgress(share, 'MP3'))], { type: 'audio/mpeg' }),
  m4b: async (onProgress, clips: Clip[], backing: Backing, ending: Ending) => m4b(finished(clips, backing, ending), ending.tags, (share) => onProgress(share, 'M4B')),
  wav: async (_, clips: Clip[], backing: Backing, ending: Ending) => wav(finished(clips, backing, ending)),
  parts: async (_, clips: Clip[], backing: Backing) => archive(exportStory(clips, backing)),
  synthesize: async (_, recipe: Recipe) => follow(recipe),
  assess: async (_, ...take: Parameters<typeof assess>) => assess(...take),
})
