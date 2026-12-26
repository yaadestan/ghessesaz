import { breaths, easySpeed, type Shaping } from '@/domain/production/shaping'
import type { Segment } from '@/domain/production/segment'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import type { RestStyle } from '@/domain/prosody/style'
import { phrasingOf, splicesFor, type Phrasing } from '@/domain/prosody/perform'
import { scoreOf } from '@/domain/prosody/score'
import type { Samples } from '@/domain/audio/signal'
import { NARRATOR } from '@/domain/story/story'
import { plainText } from '@/domain/story/delivery'

/** How much of a natural rest is made. */
export const RESTS: Record<RestStyle, { name: string; scale: number }> = {
  none: { name: 'همان‌طور که مدل خواند', scale: 0 },
  few: { name: 'کم', scale: 0.65 },
  natural: { name: 'طبیعی', scale: 1 },
  many: { name: 'شمرده', scale: 1.4 },
}
/** The rests between two lines follow the same wish; without one they are the usual ones. */
export const scaleOf = (style: RestStyle = 'natural') => RESTS[style].scale || 1

/** A person or a paid studio acted it, so its rests are meant as they are. */
const isActed = ({ voiceId, by }: Take) => voiceId === OWN_VOICE || Boolean(by)
/** Whether the program can tell where the words of a take are, and so place its rests. */
export const needsTimes = (take: Take) => !take.words && !isActed(take)

const known = new WeakMap<Samples, { how: string; phrasing: Phrasing }>()
export function phrasingFor({ text, mood, speaker }: Pick<Segment, 'text' | 'mood' | 'speaker'>, { audio, words = [] }: Pick<Take, 'audio' | 'words'>, style: RestStyle = 'natural'): Phrasing {
  const how = [style, mood, speaker === NARRATOR, words.length, text].join('|')
  const before = known.get(audio)
  if (before?.how === how) return before.phrasing
  const phrasing = phrasingOf(scoreOf(plainText(text), { mood, teller: speaker === NARRATOR, rests: scaleOf(style) }), audio, words)
  known.set(audio, { how, phrasing })
  return phrasing
}

const overlaps = (a: { from: number; to: number }, b: { from: number; to: number }, near: number) => a.from < b.to + near && b.from < a.to + near
const BESIDE = 0.15 // seconds

/** What the program does by itself so that a line is easy to follow. Where the user did something, it does nothing. */
export function naturally(segment: Segment, take: Take, style: RestStyle = 'natural', own: Shaping = {}): Required<Shaping> {
  const teller = segment.speaker === NARRATOR
  const free = <T extends { from: number; to: number }>(mine: readonly T[], theirs: Shaping['splices' | 'paces'], near: number) => mine.filter((one) => !theirs?.some((other) => overlaps(one, other, near)))
  if (style === 'none' || needsTimes(take) || isActed(take))
    return { speed: own.speed ?? easySpeed(segment.text, take.audio, teller), paces: [], splices: style === 'none' ? [] : free(breaths(take.audio, teller), own.splices, BESIDE) }
  const phrasing = phrasingFor(segment, take, style)
  const added = phrasing.rests.reduce((sum, { from, to, seconds }) => sum + seconds - (to - from), 0)
  const speed = own.speed ?? easySpeed(segment.text, take.audio, teller, added)
  return { speed, paces: free(phrasing.paces, own.paces, 0), splices: free(splicesFor(phrasing, speed), own.splices, BESIDE) }
}
