import { SAME_VOICE } from '../casting/likeness'
import type { Mood } from '../story/mood'
import { isSound, type Take } from './take'

/**
 * A story that Pokka speaks for free, with single lines acted by a paid studio. Here: which lines are worth paying for, and what
 * fits in the money that the user allows. Nothing here spends anything.
 */

/** Semitones around the pitch of a clip in which a take is still the same person. */
export const SAME_PERSON = 1.5
/** Seeds are numbered on: beyond this, a line was made again after its first round. */
const OFTEN = 9
const STRONG: readonly Mood[] = ['sad', 'afraid', 'excited']

/** Best reason first. */
export const REASONS = {
  misread: 'غلط خوانده',
  question: 'سؤال را خبری گفته',
  pitch: 'صدایش از نقش دور است',
  redone: 'چند بار از نو ساخته شده',
  feeling: 'لحن پرحس',
} as const
export type Reason = keyof typeof REASONS
const ORDER = Object.keys(REASONS) as Reason[]

export interface Heard {
  mood: Mood
  /** The take that is in the story now. */
  chosen: Take
  /** Every take that the free performer made with this voice. */
  takes: readonly Take[]
  /** Of the clip the takes were made from, when it has one. */
  clipPitch?: number
}

export function reasonFor({ mood, chosen, takes, clipPitch }: Heard): Reason | undefined {
  // A take that the user paid for, or recorded, is what they want.
  if (chosen.by || !takes.includes(chosen)) return undefined
  if (!isSound(chosen)) return 'misread'
  if (chosen.unasked) return 'question'
  if ((chosen.likeness ?? 1) < SAME_VOICE) return 'pitch'
  const { pitch } = chosen.traits
  if (pitch !== undefined && clipPitch !== undefined && Math.abs(pitch - clipPitch) > SAME_PERSON) return 'pitch'
  if (Math.max(...takes.map(({ seed }) => seed)) > OFTEN) return 'redone'
  return STRONG.includes(mood) ? 'feeling' : undefined
}

/** One line that can be paid for. */
export interface Priced {
  id: string
  /** Credits. */
  cost: number
  reason?: Reason
}

/** What one talk of the dialogue model may hold. */
const TALK = { letters: 2000, voices: 10 }

/**
 * Lines that follow each other in the story, gathered so that they can be said as one talk. `order` is every line of the
 * story; a line that was not chosen ends a talk, so that nothing is paid for that was not asked.
 */
export function talks<T extends Priced>(order: readonly string[], lines: readonly T[], speakerOf: (line: T) => string): T[][] {
  const wanted = new Map(lines.map((line) => [line.id, line]))
  const found: T[][] = []
  let talk: T[] = []
  for (const id of order) {
    const line = wanted.get(id)
    const fits = line && costOf(talk) + line.cost <= TALK.letters && new Set([...talk, line].map(speakerOf)).size <= TALK.voices
    if (!fits && talk.length) found.push(talk), (talk = [])
    if (line) talk.push(line)
  }
  if (talk.length) found.push(talk)
  return found
}

/** Credits that the voice changer takes for a recording of this length. */
export const changerCost = (seconds: number) => Math.ceil((seconds / 60) * 1000)
/** Credits that the voice isolator takes for a recording of this length. */
export const isolatorCost = changerCost
/** The longest recording that the voice changer takes. */
export const LONGEST_CHANGE = 300 // seconds

/** The most needed first; lines of one reason stay in the order of the story. */
export const byNeed = <T extends Priced>(lines: readonly T[]): T[] => lines.toSorted((a, b) => (a.reason ? ORDER.indexOf(a.reason) : ORDER.length) - (b.reason ? ORDER.indexOf(b.reason) : ORDER.length))

export const costOf = (lines: readonly Priced[]) => lines.reduce((sum, { cost }) => sum + cost, 0)

/** What is ticked at first: the most needed lines, as far as the allowed credits go. A line that does not fit is passed over, not cut. */
export function withinBudget<T extends Priced>(lines: readonly T[], budget: number): T[] {
  let left = budget
  return byNeed(lines).filter(({ cost }) => {
    if (cost > left) return false
    left -= cost
    return true
  })
}
