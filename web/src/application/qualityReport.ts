/** Measurements of the takes a story uses now, and of the whole. They find misreading, noise, pace and pitch; not the acting. */
import { hertz, noiseFloor } from '@/domain/audio/acoustics'
import { lufs, mastered } from '@/domain/audio/loudness'
import { RATE, seconds, type Samples } from '@/domain/audio/signal'
import { differenceOf } from '@/domain/casting/voiceSample'
import { segmentsOf, type Segment } from '@/domain/production/segment'
import { ACCURATE, flaws, OWN_VOICE, type Take } from '@/domain/production/take'
import { boardOf, chosenTakes, clipOf, clipsOf, backingOf, LOUDNESS, type Project } from './project'
import { mix } from '@/domain/production/timeline'

const round = (x: number, digits = 2) => Math.round(x * 10 ** digits) / 10 ** digits

export const traitsOf = (take: Take) => ({
  accuracy: round(take.accuracy),
  hiss: take.hiss,
  pace: round(take.pace),
  ...(take.traits.pitch !== undefined && { pitch_hz: Math.round(hertz(take.traits.pitch)) }),
  pitch_drift_st: round(take.traits.pitchDrift, 1),
  tone_drift_db: round(take.traits.toneDrift, 1),
  seconds: round(take.audio.length / RATE),
})

/** A character's takes this far apart in pitch are heard as two people. */
const APART = 5 // semitones
const FAR = 5 // semitones or dB from the calm clip

/** What can be wrong with a line, in the words that agents read. */
export type Flag = 'misread' | 'hiss' | 'too fast' | 'too slow' | 'pitch wanders' | 'tone wanders' | 'unlike the calm clip' | 'question without its melody' | 'no rest between sentences'

export function lineQuality(project: Project, segment: Segment, take: Take | undefined) {
  const about = { line_ids: segment.lineIds, speaker: segment.speaker, mood: segment.mood }
  if (!take) return { ...about, made: false as const, flags: ['not made'] as const, score: 100 }
  const calm = clipOf(project, segment.speaker, 'neutral')
  const diff = calm && take.voiceId !== OWN_VOICE && project.performer === 'pokka' ? differenceOf(take.audio, calm.audio) : undefined
  const noise = noiseFloor(take.audio)
  const far = Boolean(diff && (Math.abs(diff.pitch ?? 0) > FAR || diff.tone > 7))
  const flags = ([
    take.accuracy < ACCURATE && 'misread',
    take.hiss && 'hiss',
    take.pace <= 0.55 && 'too fast',
    take.pace >= 2.2 && 'too slow',
    take.traits.pitchDrift > 4 && 'pitch wanders',
    take.traits.toneDrift > 6 && 'tone wanders',
    far && 'unlike the calm clip',
    take.unasked && 'question without its melody',
    take.missed && 'no rest between sentences',
  ] as const).filter((found): found is Flag => Boolean(found))
  return {
    ...about,
    made: true as const,
    ...(take.voiceId === OWN_VOICE && { recorded_by_user: true }),
    ...traitsOf(take),
    noise_floor_db: Math.round(noise),
    ...(take.accuracy < ACCURATE && { heard: take.heard, expected: segment.text }),
    ...(diff && { calm_difference: { ...(diff.pitch !== undefined && { pitch_st: round(diff.pitch, 1) }), tone_db: round(diff.tone, 1) } }),
    flags,
    score: round(flaws(take) + (far ? 3 : 0), 1),
  }
}
export type LineQuality = ReturnType<typeof lineQuality>

export function reportLines(project: Project, chosen = chosenTakes(project)): LineQuality[] {
  return segmentsOf(project.entries).map((segment) => lineQuality(project, segment, chosen.get(segment.id)))
}

/** Characters whose takes in use lie far apart in pitch. */
export function unsteady(lines: readonly LineQuality[]): { speaker: string; spread_st: number }[] {
  const pitches = Map.groupBy(lines.flatMap((line) => ('pitch_hz' in line && line.pitch_hz ? [{ speaker: line.speaker, tone: 12 * Math.log2(line.pitch_hz) }] : [])), ({ speaker }) => speaker)
  return [...pitches].flatMap(([speaker, said]) => {
    const tones = said.map(({ tone }) => tone)
    const spread = Math.max(...tones) - Math.min(...tones)
    return spread > APART ? [{ speaker, spread_st: round(spread, 1) }] : []
  })
}

const LONG_GAP = 2 // seconds

/** The whole as it would be exported: how loud, how high its peaks are, and its long silences. */
export function wholeQuality(project: Project) {
  const clips = clipsOf(project)
  const board = boardOf(project)
  const gaps = board.flatMap((clip) => (clip.gap >= LONG_GAP ? [{ before_line: clip.id.split('|')[0]!, seconds: round(clip.gap, 1) }] : []))
  if (!clips.length) return { seconds: 0, long_silences: gaps }
  const sound: Samples = mix(clips, backingOf(project, clips))
  const target = LOUDNESS[project.finish.loudness]
  const finished = target === undefined ? sound : mastered(sound, target)
  const peak = finished.reduce((top, x) => Math.max(top, Math.abs(x)), 0)
  const loud = lufs(sound)
  return {
    seconds: round(seconds(sound), 1),
    loudness_lufs_as_mixed: Number.isFinite(loud) ? round(loud, 1) : null,
    target_lufs: target ?? null,
    peak_dbfs_exported: peak ? round(20 * Math.log10(peak), 1) : null,
    long_silences: gaps.slice(0, 10),
  }
}
