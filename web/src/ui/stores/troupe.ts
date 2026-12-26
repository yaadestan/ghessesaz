import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { VoicePreview } from '@/application/ports'
import type { Project } from '@/application/project'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { actorsOf, suitable, type Actor, type Role } from '@/domain/library/actor'
import type { Asset } from '@/domain/library/asset'
import { MOODS } from '@/domain/story/mood'
import { fa } from '../digits'
import { useLibrary } from './library'
import { useSettings } from './settings'
import { useStory } from './story'

/** Characters with all their clips, for the next stories. They live in the library as voices that belong together. */
export const useTroupe = defineStore('troupe', () => {
  const library = useLibrary()
  const story = useStory()
  const error = ref('')
  const actors = computed(() => actorsOf(library.assets))

  async function attempt(work: () => Promise<void>) {
    error.value = ''
    try {
      await library.open()
      await work()
    } catch (problem) {
      error.value = problem instanceof Error ? problem.message : String(problem)
    }
  }

  /** A clip has the same id here and in the story, so that it is never kept twice. */
  const assetOf = ({ id, mood, source }: VoiceSample, name: string, actor?: Omit<Role, 'name' | 'source'>): Partial<Asset> & Pick<Asset, 'name'> => ({
    id, kind: 'voice', mood, name: `${name}، ${MOODS[mood]}`, tags: [name, ...(source === 'elevenlabs' ? ['ElevenLabs'] : [])], ...(actor && { actor: { ...actor, name, source } }),
  })

  /** What ElevenLabs made is paid for, so every version goes into the library by itself. */
  async function archive(sample: VoiceSample, spares: readonly VoiceSample[], made: Project = story.project) {
    const voice = story.owner(made).studioVoices[sample.character]
    const role = voice && { id: voice.id, voice: { ...voice } }
    for (const spare of spares) await library.archive(spare.audio, assetOf(spare, sample.character, role && { ...role, spare: true }))
    await library.archive(sample.audio, assetOf(sample, sample.character, role))
  }
  async function archivePreviews(character: string, previews: readonly VoicePreview[]) {
    for (const [i, { audio }] of previews.entries()) await library.archive(audio, { name: `پیشنهاد صدای ${fa(i + 1)} برای ${character}`, kind: 'voice', mood: 'neutral', tags: [character, 'پیشنهاد', 'ElevenLabs'] })
  }

  /** Clips that were made before the library kept them by itself. */
  const secure = (character: string, made: Project = story.project) =>
    attempt(async () => {
      for (const sample of story.owner(made).samples) {
        if (sample.character === character && sample.source === 'elevenlabs' && !library.assets.some(({ id }) => id === sample.id)) await archive(sample, [], made)
      }
    })

  /** The clips that are worth keeping: a ready voice of the program is there anyway. */
  const worth = (character: string) => story.project.samples.filter((sample) => sample.character === character && sample.source !== 'bundled')

  /** The character as it is in this story, under a name of the user's choice. */
  const keep = (character: string, name: string) =>
    attempt(async () => {
      const { credits, studioVoices: { [character]: voice } } = story.project
      const role = { id: voice?.id ?? crypto.randomUUID(), ...(voice && { voice: { ...voice } }) }
      for (const sample of worth(character)) {
        // The clip may be here already as someone else's: that character stays.
        const taken = library.assets.some(({ id, actor }) => id === sample.id && actor && actor.name !== name)
        await library.keep(sample.audio, { ...assetOf(taken ? { ...sample, id: crypto.randomUUID() } : sample, name, role), credit: credits[sample.id] })
      }
    })

  /** Gives a character of this story the voice of a kept one, in all its moods. */
  async function give(character: string, actor: Actor, made: Project = story.project) {
    const taken = new Set(made.samples.filter((sample) => sample.character !== character).map(({ id }) => id))
    const clips = await Promise.all(
      actor.clips.map(async (clip) => ({
        sample: { id: taken.has(clip.id) ? crypto.randomUUID() : clip.id, character, mood: clip.mood!, source: clip.actor!.source, audio: await library.soundOf(clip) },
        credit: clip.credit,
      })),
    )
    await secure(character, made)
    await story.recast(character, clips, actor.voice, made)
    await library.edit(actor.clips.map(({ id }) => id), () => ({ usedAt: Date.now() }))
  }
  const cast = (character: string, actor: Actor) => attempt(() => give(character, actor))

  const suitableFor = (character: string) => suitable(actors.value, character, story.genderOf(character))

  /** Whoever has no voice gets a kept character that suits it and that nobody else has yet, and else a ready voice of the program. */
  async function castReady() {
    const { project } = story
    await attempt(async () => {
      // Whoever put voices into the folder a moment ago wants them here.
      if (useSettings().engineFound) await library.refreshFolder()
      for (const character of [...story.silentCharacters]) {
        if (story.project.id !== project.id) return
        const taken = new Set(story.project.samples.map(({ id }) => id))
        const actor = suitableFor(character).find(({ name, clips }) => name === character || !clips.some(({ id }) => taken.has(id)))
        if (actor) await give(character, actor, project)
      }
    })
    // A problem with the library must not leave the story without voices.
    if (story.project.id === project.id && story.silentCharacters.length) await story.castWithStockVoices()
  }

  return { actors, suitableFor, error, worth, archive, archivePreviews, keep, cast, castReady, secure }
})
