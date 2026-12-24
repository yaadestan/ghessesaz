/**
 * Sounds that are made somewhere else, mostly by ElevenLabs' own MCP server: what to order there, and taking the result into the story.
 * What is ordered is what the program itself would send, so that it comes out as if it had been made here.
 */
import { dictionaryOf, heardText } from '@/application/dictionary'
import { newSample } from '@/application/castVoices'
import { jobOf } from '@/application/makeSounds'
import { sampleFor } from '@/domain/casting/casting'
import { directed } from '@/domain/casting/voiceBrief'
import { differenceOf, isStranger, LONGEST as CLIP_HEARD, problemsOf } from '@/domain/casting/voiceSample'
import { seconds, trim } from '@/domain/audio/signal'
import { musicPrompt, PARTS, soundPrompt } from '@/domain/library/soundBrief'
import { CREDITS_A_SECOND } from '@/domain/library/soundMakers'
import type { Credit, Kind } from '@/domain/library/asset'
import { ACCURATE, assess, OWN_VOICE } from '@/domain/production/take'
import { spokenText } from '@/domain/production/segment'
import { SCORES, type Score } from '@/domain/production/timeline'
import { actedText, plainText } from '@/domain/story/delivery'
import type { Ambience, Cue } from '@/domain/story/story'
import { respell } from '@/domain/text/lexicon'
import { voiceOf } from '@/application/project'
import { decode } from '@/infrastructure/audio/codec'
import { SIMILARITY } from '@/infrastructure/studio/elevenLabsStudio'
import { recognizer } from '../services'
import { useLibrary } from '../stores/library'
import { usePronunciation } from '../stores/pronunciation'
import { useStory } from '../stores/story'
import { useTroupe } from '../stores/troupe'
import { entryOf, look, openStory, Refusal, sameStory, segmentFor, short, type Context } from './context'
import { mixTools } from './mix'
import { moodNamed, showDesk } from './story'

const MODEL = { speech: 'eleven_v4', designer: 'eleven_ttv_v4', effect: 'eleven_text_to_sound_v3', music: 'eleven_music_v2_5' }
/** The longest sound taken for each use, in seconds. */
const LONGEST = { clip: 60, take: 120, effect: 190, ambience: 190, music: 600, library: 600 }

const round = (x: number) => Math.round(x * 100) / 100
const isScore = (target: string): target is Score => (SCORES as readonly string[]).includes(target)
const spelled = () => dictionaryOf('elevenlabs', usePronunciation().own)

function speakerNamed(character: string | undefined) {
  const story = useStory()
  if (!character || !story.characters.includes(character)) throw new Refusal(`Give "character", one of: ${story.characters.join('، ')}.`)
  return character
}

function soundAt(target: string | undefined) {
  if (!target) throw new Refusal('Give "target": a sound or background line id, "intro", "music" or "outro".')
  if (isScore(target)) return { score: target }
  const entry = entryOf(target)
  if (entry.kind !== 'cue' && entry.kind !== 'ambience') throw new Refusal('The target is not a sound, a background or a place of music.')
  return { entry: entry as Cue | Ambience }
}

export const elsewhereTools = {
  sound_order({ for: wanted, character, mood: feeling, line_id, target }: { for: 'clip' | 'line' | 'sound'; character?: string; mood?: string; line_id?: string; target?: string }) {
    const story = openStory()
    look()
    const { project } = story
    const speech = (name: string, mood: string, script: string, stability: number) => {
      const voice = project.studioVoices[name]
      return {
        text: script,
        model_id: MODEL.speech,
        language_code: 'fa',
        voice_settings: { stability, similarity_boost: SIMILARITY },
        ...(voice ? { voice_id: voice.id } : { voice_description: story.briefOf(name, 'neutral').description }),
        estimated_credits: script.length,
        mood,
      }
    }
    if (wanted === 'clip') {
      const name = speakerNamed(character)
      const mood = feeling ? moodNamed(feeling) : 'neutral'
      const brief = story.briefOf(name, mood)
      const calm = sampleFor(project.samples, name, 'neutral')
      return {
        ...speech(name, mood, respell(brief.script, spelled()), brief.stability),
        voice_description: brief.description,
        design_model_id: MODEL.designer,
        limits: `3 to ${CLIP_HEARD} seconds of clean speech without music or room noise; only the first ${CLIP_HEARD} seconds are used.`,
        ...(calm && mood !== 'neutral' && { same_person: 'Use the voice that made the calm clip (or one copied from it). Another voice makes the character change with its mood.' }),
        then: { tool: 'add_sound', use: 'clip', character: name, mood },
      }
    }
    if (wanted === 'line') {
      if (!line_id) throw new Refusal('for "line" needs "line_id".')
      const segment = segmentFor(line_id)
      const text = spokenText(respell(actedText(segment.text), spelled(), segment.said), segment.mood)
      const { script, stability } = directed(text, segment.mood, project.wishes[segment.id])
      return {
        ...speech(segment.speaker, segment.mood, script, stability),
        ...(segment.lineIds.length > 1 && { covers_lines: segment.lineIds.map(short) }),
        limits: `One take of exactly this text, at most ${LONGEST.take} seconds, without music.`,
        then: { tool: 'add_sound', use: 'take', line_id: short(segment.lineIds[0]!) },
      }
    }
    const { score, entry } = soundAt(target)
    const then = { tool: 'add_sound', use: 'sound', target: score ?? short(entry!.id) }
    if (score) {
      const note = project.notes.music[score]
      const length = note?.seconds || PARTS[score][1]
      return { prompt: note?.prompt || musicPrompt(score, 'calm', 'box'), seconds: length, model_id: MODEL.music, instrumental: true, estimated_credits: 'depends on the plan; ask ElevenLabs with estimate_only', then }
    }
    const { request, name } = jobOf(entry!)
    const prompt = request.prompt || soundPrompt(name, entry!.kind === 'cue' ? 'effect' : 'ambience')
    if (!prompt) throw new Refusal(`«${name}» has no English description; write one with sounds set (prompt) first.`)
    return { prompt, seconds: Math.min(30, request.seconds), loop: request.loop, model_id: MODEL.effect, estimated_credits: Math.round(Math.min(30, request.seconds) * CREDITS_A_SECOND), then }
  },

  async add_sound(args: { source: string; use: 'clip' | 'take' | 'sound' | 'library'; character?: string; mood?: string; line_id?: string; target?: string; name?: string; kind?: Kind; origin?: 'elevenlabs' | 'other'; credit?: string; gain_db?: number }, context: Context) {
    const { use, origin = 'elevenlabs' } = args
    const file = context.files.source!
    const sound = await decode(await file.bytes()).catch(() => Promise.reject(new Refusal('The file could not be read as audio.')))
    const length = seconds(sound)
    const story = use === 'library' ? useStory() : sameStory()
    const by = origin === 'elevenlabs' ? 'ElevenLabs' : args.credit
    const credit: Credit = { title: args.name ?? file.name.replace(/\.[^.]*$/u, ''), ...(by && { creator: by }) }
    const tooLong = (longest: number) => {
      if (length > longest) throw new Refusal(`It is ${round(length)} s long; at most ${longest} s are taken as this.`)
      if (length < 0.2) throw new Refusal('There is hardly any sound in it.')
    }

    if (use === 'library') {
      tooLong(LONGEST.library)
      const asset = await useLibrary().keep(sound, { name: credit.title, ...(args.kind && { kind: args.kind }), credit, ...(by && { tags: [by] }) })
      return { kept: { library_id: asset.id, name: asset.name, kind: asset.kind, seconds: round(asset.seconds) } }
    }

    if (use === 'clip') {
      tooLong(LONGEST.clip)
      const name = speakerNamed(args.character)
      const mood = args.mood ? moodNamed(args.mood) : 'neutral'
      const sample = newSample(name, mood, origin === 'elevenlabs' ? 'elevenlabs' : 'uploaded', sound)
      if (seconds(sample.audio) < 0.5) throw new Refusal('There is hardly any voice in it.')
      const calm = sampleFor(story.project.samples, name, 'neutral')
      const replaced = story.project.samples.some((known) => known.character === name && known.mood === mood)
      showDesk()
      await story.addSample(sample, credit)
      // What was paid for is kept for other stories.
      if (origin === 'elevenlabs') {
        await useLibrary().open()
        await useTroupe().archive(sample, [])
      }
      const problems = problemsOf(sample.audio)
      const other = mood !== 'neutral' && calm ? differenceOf(sample.audio, calm.audio) : undefined
      return {
        clip: { character: name, mood, seconds: round(seconds(sample.audio)), ...(replaced && { replaced_the_earlier_one: true }) },
        ...(length > CLIP_HEARD && { cut: `Only the first ${CLIP_HEARD} seconds are used.` }),
        ...(problems.length && { problems }),
        ...(other && { from_the_calm_clip: { semitones: other.pitch === undefined ? undefined : round(other.pitch), tone_db: round(other.tone) } }),
        ...(other && calm && isStranger(sample, calm.audio) && { warning: 'This may sound like another person than the calm clip. Let the user listen to both before making lines.' }),
        next: 'Lines of this mood need new takes (produce). Only use a voice that the user has permission for.',
      }
    }

    if (use === 'take') {
      tooLong(LONGEST.take)
      if (!args.line_id) throw new Refusal('use "take" needs "line_id".')
      const segment = segmentFor(args.line_id)
      const { project } = story
      const audio = trim(sound)
      await recognizer().prepare(() => {})
      const heard = await recognizer().transcribe(audio)
      // What the recogniser should hear: the words, as they are written for the voice.
      const words = spokenText(heardText(plainText(segment.text), spelled(), segment.said), segment.mood)
      const seed = Math.max(0, ...(project.takes[segment.id] ?? []).map((take) => take.seed)) + 1
      const take = assess(words, audio, heard, seed, voiceOf(project, segment) ?? OWN_VOICE)
      showDesk()
      await story.setTakes(segment.id, [...(project.takes[segment.id] ?? []), take])
      await story.pin(segment.id, seed)
      if (by) await useLibrary().archive(audio, { name: `${segment.speaker}: ${plainText(segment.text)}`.slice(0, 60), kind: 'voice', mood: segment.mood, tags: [segment.speaker, by], credit })
      return {
        take: { line_id: short(segment.lineIds[0]!), seed, in_use: true, seconds: round(seconds(audio)), accuracy: round(take.accuracy), heard },
        ...(take.accuracy < ACCURATE && { warning: 'The recogniser heard other words than the line has. Listen to it, or choose another take (takes).' }),
      }
    }

    const { score, entry } = soundAt(args.target)
    tooLong(score ? LONGEST.music : entry!.kind === 'cue' ? LONGEST.effect : LONGEST.ambience)
    return mixTools.sounds(
      { action: 'set', target: score ?? short(entry!.id), path: file.name, name: args.name, gain_db: args.gain_db, credit, sound },
      context,
    )
  },
}
