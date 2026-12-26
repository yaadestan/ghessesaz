import { median, RATE, type Samples } from '@/domain/audio/signal'
import { creditLine, type Credit } from '@/domain/library/asset'
import type { Gender } from '@/domain/casting/gender'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import { combined } from '@/domain/production/effects'
import { commonPitch, polished } from '@/domain/production/polish'
import { chooseTakes } from '@/domain/production/selection'
import { BACKGROUND, bedsOf, isHeard, mix, restsOf, SCORE, SCORES, timeline, type Backing, type Clip, type Edit, type Music, type Score, type Track } from '@/domain/production/timeline'
import { beatsOf, isSegment, segmentsOf, type Beat, type Segment } from '@/domain/production/segment'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import { sampleFor } from '@/domain/casting/casting'
import { plainText, type PerformerName } from '@/domain/story/delivery'
import type { Mood } from '@/domain/story/mood'
import type { RestStyle } from '@/domain/prosody/style'
import { NO_NOTES, type Notes } from '@/domain/story/notes'
import type { Entry } from '@/domain/story/story'
import { naturally, scaleOf } from './phrasing'
import { edited, shapedSound, type Edited, type Made } from './editSound'

/** A voice kept in the ElevenLabs account, so that new moods get the same voice. */
export interface StudioVoice {
  id: string
  description: string
  /** Of a ready voice that was chosen from a list. */
  name?: string
}

export interface ProjectSummary {
  id: string
  title: string
  changedAt: number
}

/** Everything about one story, from its text to the takes of its lines. */
export interface Project extends ProjectSummary {
  source: string
  performer: PerformerName
  entries: Entry[]
  /** How the script wants its voices and its music. */
  notes: Notes
  /** Whether a man or a woman plays a character, where the user said so. */
  genders?: Record<string, Gender>
  /** Which of the ready voices it was cast with; not known of stories of earlier versions. See READY_VOICES. */
  readyVoices?: number
  samples: VoiceSample[]
  /** What the speech model speaks from in place of a clip, by the clip: see settleVoices.ts. */
  settled?: Record<string, Samples>
  studioVoices: Record<string, StudioVoice>
  /** The sounds of the scenes and of their backgrounds, by entry. */
  cueSounds: Record<string, Samples>
  takes: Record<string, Take[]>
  /** The seed the user chose for a segment. */
  pins: Record<string, number>
  /** What the user asked the ElevenLabs actor for, by segment. */
  wishes: Record<string, string>
  edits: Record<string, Edit>
  /** How much the voices rest; natural when it is not said. */
  rests?: RestStyle
  tracks: Record<string, Track>
  /** Before, under and after the story. */
  intro?: Music
  music?: Music
  outro?: Music
  /** Who made the sounds that were found somewhere: by entry, by clip, and by the place of the music. */
  credits: Record<string, Credit>
  finish: Finish
}

/** What the finished file is like, besides its sound. */
export interface Finish {
  author: string
  /** A picture as a data address. */
  cover?: string
  loudness: Loudness
  /** The voices stay as they were made, without the work of the studio. */
  raw?: boolean
}
/** How loud the finished file is, in LUFS; nothing leaves it as it was mixed. */
export const LOUDNESS = { podcast: -16, night: -23, mixed: undefined } as const
export type Loudness = keyof typeof LOUDNESS

export const summaryOf = ({ id, title, changedAt }: ProjectSummary): ProjectSummary => ({ id, title, changedAt })

/** Raised when stories of earlier versions should get other ready voices. */
export const READY_VOICES = 3

export const newProject = (id: string): Project => ({
  id,
  title: '',
  changedAt: Date.now(),
  source: '',
  performer: 'pokka',
  entries: [],
  notes: NO_NOTES,
  samples: [],
  studioVoices: {},
  cueSounds: {},
  takes: {},
  pins: {},
  wishes: {},
  edits: {},
  tracks: {},
  credits: {},
  finish: { author: '', loudness: 'podcast' },
})

/** The clip that a character speaks a mood from. */
export const clipOf = ({ samples, tracks }: Project, speaker: string, mood: Mood) => sampleFor(samples, speaker, tracks[speaker]?.steady ? 'neutral' : mood)

/** The sound that the speech model copies for a clip. */
export const spokenFrom = ({ settled }: Pick<Project, 'settled'>, clip: VoiceSample) => settled?.[clip.id] ?? clip.audio

const VOICE: Record<PerformerName, (project: Project, segment: Segment) => string | undefined> = {
  pokka: (project, { speaker, mood }) => clipOf(project, speaker, mood)?.id,
  elevenlabs: (project, { speaker }) => project.studioVoices[speaker]?.id,
}

/** The clip or the studio voice that would speak the segment now. */
export const voiceOf = (project: Project, segment: Segment) => VOICE[project.performer](project, segment)

/** Every voice that a character has: its clip of each mood, and its studio voice. */
export const voicesOf = ({ samples, studioVoices }: Project, speaker: string) => [
  ...samples.filter(({ character }) => character === speaker).map(({ id }) => id),
  studioVoices[speaker]?.id,
]

/** The takes made with the voice the segment would use now, and what the user said themselves; takes of a replaced clip are out. */
export function validTakes(project: Project, segment: Segment): Take[] {
  const voiceId = voiceOf(project, segment)
  return (project.takes[segment.id] ?? []).filter((take) => take.voiceId === voiceId || take.voiceId === OWN_VOICE)
}

/**
 * What goes once a segment was made again: every earlier take of its voice, not only the one in use. The others were made with it,
 * so they have the same wrong pronunciation and could be chosen next. What the user said or paid for stays, unless it was in use.
 * Nothing goes without a newer take.
 */
export function outdatedTakes(project: Project, segment: Segment, before: readonly Take[], used: Take | undefined): Take[] {
  const last = Math.max(0, ...before.map(({ seed }) => seed))
  const now = validTakes(project, segment)
  return now.some(({ seed }) => seed > last) ? now.filter((take) => take.seed <= last && ((take.voiceId !== OWN_VOICE && !take.by) || take.seed === used?.seed)) : []
}

/** A paid take is used when it was asked for, so that undoing gives back what was there; alone, it is used anyway. */
function inQuestion(project: Project, segment: Segment): Take[] {
  const takes = validTakes(project, segment)
  const free = takes.filter(({ by, seed }) => !by || seed === project.pins[segment.id])
  return free.length ? free : takes
}

/** The take of every finished segment, chosen voice by voice. */
export function chosenTakes(project: Project): Map<string, Take> {
  const chosen = new Map<string, Take>()
  for (const said of Map.groupBy(segmentsOf(project.entries), ({ speaker }) => speaker).values()) {
    const voices = Map.groupBy(said, (segment) => voiceOf(project, segment))
    const calm = voiceOf(project, { ...said[0]!, mood: 'neutral' })
    let near: number | undefined
    // The calm voice comes first: the other moods are chosen to fit it.
    for (const [, segments] of [...voices].sort(([a], [b]) => Number(b === calm) - Number(a === calm))) {
      const found = chooseTakes(segments.map((s) => ({ segmentId: s.id, takes: inQuestion(project, s), pinned: project.pins[s.id] })), near)
      for (const [id, take] of found) chosen.set(id, take)
      const pitches = [...found.values()].flatMap(({ traits }) => traits.pitch ?? [])
      if (pitches.length) near ??= median(pitches)
    }
  }
  return chosen
}

/** A take by what it sounds like: the same seed gives another sound when a pronunciation was changed. */
export const takeKey = ({ seed, voiceId, audio }: Take) => `${voiceId}/${seed}/${audio.length}`

const starts = new WeakMap<Samples, Map<number, Samples>>()
/** As much of a sound as its place wants; the same object every time. */
function startOf(sound: Samples, length: number): Samples {
  const size = Math.round(length * RATE)
  if (size >= sound.length) return sound
  const known = starts.get(sound) ?? new Map<number, Samples>()
  starts.set(sound, known)
  if (!known.has(size)) known.set(size, sound.slice(0, size))
  return known.get(size)!
}
/** A take after the usual work of a studio, unless the user wants it as it came. */
function studioSound({ samples, settled, finish }: Project, { audio, voiceId, by }: Take): Samples {
  if (finish.raw) return audio
  const clip = samples.find(({ id }) => id === voiceId)
  const calms = samples.filter(({ mood }) => mood === 'neutral')
  const calm = clip && calms.find(({ character }) => character === clip.character)
  // A paid take was not made from the clip: it is brought straight to the colour of the calm voice.
  // What was acted keeps its pitch.
  const pitch = calm && !by ? commonPitch(spokenFrom({ settled }, clip), spokenFrom({ settled }, calm)) : undefined
  return polished(audio, calm && { clip: by ? calm.audio : spokenFrom({ settled }, clip), calm: calm.audio, cast: calms.map((one) => one.audio), pitch })
}
const isScore = (id: string): id is Score => (SCORES as readonly string[]).includes(id)
/** A sound of the story as it was made: the chosen take, a sound of the scene, a background, or a piece of music by its place. */
export function madeSound(project: Project, id: string, take?: Take): Made | undefined {
  if (take) return { key: takeKey(take), audio: studioSound(project, take) }
  const found = isScore(id) ? project[id]?.sound : project.cueSounds[id]
  const entry = project.entries.find((known) => known.id === id)
  return found && { key: `${found.length}`, audio: entry?.kind === 'cue' ? startOf(found, entry.seconds) : found }
}
const spoken = new WeakMap<readonly Entry[], Map<string, Segment>>()
/** What is changed about a sound, with what is set for everything its character says. */
export function editOf({ entries, edits, tracks, rests }: Project, id: string, take?: Take): Edit | undefined {
  if (!spoken.has(entries)) spoken.set(entries, new Map(segmentsOf(entries).map((segment) => [segment.id, segment])))
  const segment = spoken.get(entries)!.get(id)
  const own = edits[id]
  const { effects, speed: usual } = tracks[segment?.speaker ?? ''] ?? {}
  const asked = usual === undefined ? own?.speed : usual * (own?.speed ?? 1)
  if (!segment || !take) return effects || usual !== undefined ? { ...own, effects: combined(effects, own?.effects), speed: asked } : own
  const key = takeKey(take)
  const here = <T extends { take: string }>(all: readonly T[] = []) => all.filter((one) => one.take === key)
  const { speed, paces, splices } = naturally(segment, take, own?.rests ?? rests, { speed: asked, paces: here(own?.paces), splices: here(own?.splices) })
  if (!effects && speed === (own?.speed ?? 1) && !paces.length && !splices.length) return own
  return {
    ...own,
    ...(splices.length && { splices: [...splices.map((splice) => ({ ...splice, take: key })), ...(own?.splices ?? [])] }),
    // No word belongs to these: the user has not set them.
    ...(paces.length && { paces: [...paces.map((pace) => ({ ...pace, take: key, words: '', nth: 0 })), ...(own?.paces ?? [])] }),
    effects: combined(effects, own?.effects),
    speed,
  }
}
/** With everything that was changed about it. */
export const editedSound = (project: Project, id: string, take?: Take): Edited | undefined => {
  const made = madeSound(project, id, take)
  return made && edited(made, editOf(project, id, take))
}
/** A take as it is heard in the story. */
export const soundOfTake = (project: Project, segmentId: string, take: Take) => shapedSound({ key: takeKey(take), audio: studioSound(project, take) }, editOf(project, segmentId, take)).sound
const finder = (project: Project, chosen: ReadonlyMap<string, Take>) => (id: string) => {
  const take = chosen.get(id)
  const made = madeSound(project, id, take)
  return made && shapedSound(made, editOf(project, id, take)).sound
}

/** Works out the sound of one line after another, so that whoever asks can rest in between. They are remembered; the board then has them at once. */
export function* workOut(project: Project, chosen: ReadonlyMap<string, Take>): Generator<void> {
  const soundOf = finder(project, chosen)
  for (const id of chosen.keys()) {
    soundOf(id)
    yield
  }
}

export function clipsOf(project: Project): Clip[] {
  return timeline(beatsOf(project.entries), finder(project, chosenTakes(project)), project.edits, project.tracks, scaleOf(project.rests))
}

const LETTERS_A_SECOND = 13
const nothing = new Map<number, Samples>()
const silent = new Float32Array(30 * RATE)
/** Silence as long as a beat may become. The same object for the same length, all of them in one piece of memory. */
function placeFor(beat: Beat): Samples {
  const length = isSegment(beat) ? 0.4 + plainText(beat.text).length / LETTERS_A_SECOND : 'seconds' in beat ? beat.seconds : 0
  const size = Math.min(silent.length, Math.round(length * 10) * (RATE / 10))
  if (!nothing.has(size)) nothing.set(size, silent.subarray(0, size))
  return nothing.get(size)!
}

/** The whole story in time, also what has no sound yet, so that there is something to see and to arrange from the start. */
export function boardOf(project: Project, chosen = chosenTakes(project)): Clip[] {
  const beats = beatsOf(project.entries)
  const byId = new Map(beats.map((beat) => [beat.id, beat]))
  const soundOf = finder(project, chosen)
  return timeline(beats, (id) => soundOf(id) ?? placeFor(byId.get(id)!), project.edits, project.tracks, scaleOf(project.rests)).map((clip) => (soundOf(clip.id) ? clip : { ...clip, muted: true, planned: true }))
}

/** The music and the backgrounds. What is muted keeps its place, so that nothing else moves. */
export function backingOf(project: Project, clips: readonly Clip[]): Backing {
  const { edits, tracks } = project
  const gainOf = (id: string, usual: number) => (edits[id]?.muted ? -Infinity : usual + (edits[id]?.gain ?? 0))
  const scores = SCORES.flatMap((score) => {
    const music = project[score]
    if (!music) return []
    return [[score, { ...music, sound: editedSound(project, score)!.sound, gain: isHeard(tracks, SCORE) ? gainOf(score, music.gain + (tracks[SCORE]?.gain ?? 0)) : -Infinity }] as const]
  })
  const beds = isHeard(tracks, BACKGROUND) ? bedsOf(beatsOf(project.entries), clips, (id) => editedSound(project, id)?.sound, tracks[BACKGROUND]) : []
  return { ...Object.fromEntries(scores), ...(tracks[SCORE]?.rises && { rests: restsOf(clips) }), beds: beds.map((bed) => ({ ...bed, gain: gainOf(bed.id, bed.gain) })) }
}

/** The makers of the sounds that are in the story now, each one once. */
export function creditsOf({ credits, entries, samples, ...project }: Project): Credit[] {
  const inUse = new Set([...entries.map(({ id }) => id), ...samples.map(({ id }) => id), ...SCORES.filter((score) => project[score])])
  const used = Object.entries(credits).flatMap(([place, credit]) => (inUse.has(place) ? [credit] : []))
  return [...new Map(used.map((credit) => [credit.page ?? credit.title, credit])).values()]
}

/** The list of makers as a text file for the user. */
export const creditsText = (project: Project) => `صداهای «${project.title}»\n\n${creditsOf(project).map(creditLine).join('\n')}\n`

export function mixProject(project: Project): Samples {
  const clips = clipsOf(project)
  return mix(clips, backingOf(project, clips))
}
