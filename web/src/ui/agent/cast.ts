/** Voices: ready, kept and uploaded clips, effects, and what ElevenLabs makes, which costs money. */
import { newSample } from '@/application/castVoices'
import { sampleFor, uncast } from '@/domain/casting/casting'
import type { Gender } from '@/domain/casting/gender'
import { STOCK_VOICE_IDS, STOCK_VOICES, type StockVoice } from '@/domain/casting/stockVoices'
import { isStranger, problemsOf } from '@/domain/casting/voiceSample'
import { seconds } from '@/domain/audio/signal'
import { PRESETS, type Effects } from '@/domain/production/effects'
import type { Mood } from '@/domain/story/mood'
import { decode, wav } from '@/infrastructure/audio/codec'
import { fa } from '../digits'
import { useCasting } from '../stores/casting'
import { useLibrary } from '../stores/library'
import { useSameVoice } from '../stores/sameVoice'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import { useStudio } from '../stores/studio'
import { useTroupe } from '../stores/troupe'
import { askedOfUser, openStory, Refusal, sameStory, type Context } from './context'
import { moodNamed, showDesk } from './story'

function known(character: string) {
  const story = useStory()
  if (!story.characters.includes(character)) throw new Refusal(`Nobody is called «${character}». The speakers: ${story.characters.join('، ')}.`)
  return character
}

/** An empty object removes all effects. */
export const effectsOf = (effects: object): Effects | undefined => (Object.keys(effects).length ? (effects as Effects) : undefined)

function castOf(name: string) {
  const story = useStory()
  const calm = story.project.samples.find((sample) => sample.character === name && sample.mood === 'neutral')
  const track = story.project.tracks[name]
  const used = story.moodsUsed(name)
  const unused = story.project.samples.filter((sample) => sample.character === name && !used.includes(sample.mood)).map(({ mood }) => mood)
  return {
    name,
    gender: story.genderOf(name) ?? 'unknown',
    ...(story.wrongGender(name) && { calm_clip_sounds_like_a: story.wrongGender(name) }),
    moods: used.map((mood) => {
      const sample = sampleFor(story.project.samples, name, mood)
      if (!sample) return { mood, clip: 'MISSING' }
      const problems = problemsOf(sample.audio)
      return {
        mood,
        clip: sample.source,
        ...(sample.mood !== mood && { borrowed_from: sample.mood }),
        seconds: Number(seconds(sample.audio).toFixed(1)),
        ...(problems.length && { problems }),
        ...(calm && sample !== calm && isStranger(sample, calm.audio) && { sounds_unlike_the_calm_clip: true }),
      }
    }),
    ...(unused.length && { clips_of_moods_no_line_has: unused }),
    elevenlabs_voice: Boolean(story.project.studioVoices[name]),
    ...(track?.effects && { effects: track.effects }),
    ...(track?.speed && { speed: track.speed }),
    ...(track?.steady && { steady: true }),
  }
}

export const castTools = {
  async cast_read({ character }: { character?: string }) {
    const story = openStory()
    const library = useLibrary()
    await library.open()
    return {
      characters: (character ? [known(character)] : story.characters).map(castOf),
      ready_voices: STOCK_VOICE_IDS.map((id) => ({ id, name: STOCK_VOICES[id] })),
      kept_characters: useTroupe().actors.map(({ name, clips }) => ({ name, moods: clips.map(({ mood }) => mood) })),
      library_voices: library.assets.filter(({ kind, actor, file }) => kind === 'voice' && !actor && !file).slice(0, 30).map(({ id, name, mood, tags }) => ({ id, name, mood, tags })),
    }
  },

  async cast_set(args: { character: string; gender?: Gender; ready_voice?: StockVoice | 'auto'; kept_character?: string; clip_path?: string; library_id?: string; mood?: string; remove_mood?: boolean; keep_as?: string; effects?: object; preset?: string; speed?: number; steady?: boolean }, { files }: Context) {
    const story = sameStory()
    const studio = useStudio()
    const troupe = useTroupe()
    const { character, ready_voice, kept_character, library_id, remove_mood, keep_as, effects, preset, speed, steady } = args
    const mood: Mood = args.mood ? moodNamed(args.mood) : 'neutral'
    showDesk()
    if (character === '*') {
      if (ready_voice !== 'auto') throw new Refusal('"*" goes with ready_voice "auto" only.')
      const silent = uncast(story.project.samples, story.characters)
      await story.castWithStockVoices()
      return { cast: silent, characters: story.characters.map(castOf) }
    }
    known(character)
    let done = false
    let note: string | undefined
    if (args.gender) {
      await story.setGender(character, args.gender)
      done = true
    }
    if (ready_voice) {
      if (ready_voice === 'auto') throw new Refusal('ready_voice "auto" goes with character "*".')
      await story.recast(character, [{ sample: await story.stockSample(character, ready_voice) }], undefined)
      done = true
    }
    if (kept_character) {
      await useLibrary().open()
      const actor = troupe.actors.find(({ name }) => name === kept_character)
      if (!actor) throw new Refusal(`No kept character «${kept_character}» (cast_read).`)
      await troupe.cast(character, actor)
      if (troupe.error) throw new Refusal(troupe.error)
      done = true
    }
    if (args.clip_path || library_id) {
      let sound
      let source: 'uploaded' | 'library' | 'bundled' = 'uploaded'
      let credit
      if (library_id) {
        const library = useLibrary()
        await library.open()
        const asset = library.assets.find(({ id, kind }) => id === library_id && kind === 'voice')
        if (!asset) throw new Refusal(`No library voice "${library_id}" (cast_read).`)
        sound = await library.soundOf(asset)
        source = asset.file ? 'bundled' : 'library'
        credit = asset.credit
      } else sound = await decode(await files.clip_path!.bytes()).catch(() => Promise.reject(new Refusal('The file could not be read as audio.')))
      const sample = newSample(character, mood, source, sound)
      if (!sample.audio.length) throw new Refusal('The clip is silent.')
      await story.addSample(sample, credit)
      const problems = problemsOf(sample.audio)
      if (problems.length) note = `The clip has problems that will be heard in the story: ${problems.join(', ')}.`
      done = true
    }
    if (remove_mood) {
      const sample = story.project.samples.find((s) => s.character === character && s.mood === mood)
      if (!sample) throw new Refusal(`«${character}» has no clip of its own for ${mood}.`)
      await story.removeSample(sample.id)
      done = true
    }
    if (keep_as) {
      await useLibrary().open()
      await troupe.keep(character, keep_as)
      if (troupe.error) throw new Refusal(troupe.error)
      if (!troupe.worth(character).length) note = 'Nothing was kept: the ready voices of the program are there anyway. Only a character with clips of its own can be kept.'
      done = true
    }
    if (effects || preset) {
      const chosen = preset ? PRESETS.find(({ name }) => name === preset)?.effects : effectsOf(effects!)
      await studio.setTrack(character, { effects: chosen })
      done = true
    }
    if (speed !== undefined) {
      await studio.setSpeed(character, speed)
      done = true
    }
    if (steady !== undefined) {
      await studio.setTrack(character, { steady })
      done = true
    }
    if (!done) throw new Refusal('Nothing to do: give ready_voice, kept_character, clip_path, library_id, remove_mood, keep_as, effects, preset, speed or steady.')
    return { ...castOf(character), ...(note && { note }) }
  },

  async cast_elevenlabs({ action, character, mood: wanted, choice = 0 }: { action: string; character: string; mood?: string; choice?: number }, { save }: Context) {
    const story = sameStory()
    known(character)
    const casting = useCasting()
    const same = useSameVoice()
    if (!useSettings().elevenLabsKey.trim()) throw new Refusal('There is no ElevenLabs key. Only the user can enter one, in the studio page under «صداها را می‌سازد».')
    const mood = wanted ? moodNamed(wanted) : undefined
    const offers = () => ({ offers: (casting.previews[character] ?? []).map((_, i) => i), same_voice_offers: same.subject?.character === character ? same.offers.map((_, i) => i) : [] })
    const finish = () => {
      const error = casting.error || same.error
      if (error) throw new Error(error)
      return { ...offers(), ...(casting.note && { note: casting.note }), cast: castOf(character) }
    }
    const paid = (what: string, work: () => Promise<unknown>) => askedOfUser(what, () => work().then(finish))
    showDesk()
    switch (action) {
      case 'design':
        return paid(`voices for ${character}`, () => casting.design(character))
      case 'record_mood':
        if (!mood) throw new Refusal('record_mood needs "mood".')
        return paid(`clip of ${character}`, () => casting.recordMood(character, mood))
      case 'record_missing':
        if (!casting.pending(character).length) throw new Refusal('Every mood of this character has its own clip already.')
        return paid(`clips of ${character}`, () => casting.recordPending(character))
      case 'choose': {
        const offer = casting.previews[character]?.[choice]
        if (!offer) throw new Refusal('There is no such offer; use design first.')
        await casting.choose(character, offer)
        return finish()
      }
      case 'same_voice': {
        if (!mood) throw new Refusal('same_voice needs "mood".')
        if (!sampleFor(story.project.samples, character, 'neutral')) throw new Refusal('Cast a calm clip first.')
        const line = same.line(character, mood)
        return paid(`same voice of ${character}`, async () => {
          if (!(await casting.agreed(`«${character}» با همین صدا لحن دیگری بگوید؟`, line.length, ' (و یک جای صدا در حساب ElevenLabs برای کپی صدا)', false))) return
          same.open(character, mood)
          await same.make(line)
        })
      }
      case 'accept': {
        const offer = same.subject?.character === character ? same.offers[choice] : undefined
        if (!offer) throw new Refusal('There is no such same_voice offer.')
        await same.accept(offer)
        return finish()
      }
      default: {
        const sound = casting.previews[character]?.[choice]?.audio ?? (same.subject?.character === character ? same.offers[choice]?.audio : undefined)
        if (!sound) throw new Refusal('There is no such offer to listen to.')
        return { file: await save(wav(sound), `${character} ${fa(choice + 1)}.wav`), note: 'Ask the user to listen.' }
      }
    }
  },
}
