import { flaws, type Take } from './take'

/** The takes of one segment; `pinned` is the seed the user chose, which is never overruled. */
export interface Candidates {
  segmentId: string
  takes: readonly Take[]
  pinned?: number
}

const allowed = ({ takes, pinned }: Candidates) => {
  const chosen = takes.filter((take) => take.seed === pinned)
  return chosen.length ? chosen : takes
}

const MOOD_LEAP = 2 // semitones
const distance = (take: Take, pitch: number) => (take.traits.pitch === undefined ? 0 : Math.abs(take.traits.pitch - pitch))

/**
 * Chooses one take for every segment of ONE voice (a character with one clip). With the same clip and sentence the model's pitch
 * wanders by half an octave from seed to seed, so the best takes one by one do not sound like one person. Every pitch that occurs is
 * tried as the common one, and the one with the least total cost wins.
 *
 * `near` is the pitch of the same character's calm voice, when these are spoken from the clip of another mood: a mood may be higher or lower, but not
 * so much that somebody else seems to speak.
 */
export function chooseTakes(voice: readonly Candidates[], near?: number): Map<string, Take> {
  const candidates = voice.filter((c) => c.takes.length).map((c) => ({ id: c.segmentId, takes: allowed(c).map((take) => ({ take, flaws: flaws(take) })) }))
  const pitches = candidates.flatMap((c) => c.takes.map(({ take }) => take.traits.pitch)).filter((pitch) => pitch !== undefined)
  let best: { cost: number; chosen: Map<string, Take> } | undefined
  for (const pitch of pitches.length ? new Set(pitches) : [0]) {
    const chosen = new Map<string, Take>()
    let cost = near === undefined ? 0 : candidates.length * Math.max(0, Math.abs(pitch - near) - MOOD_LEAP)
    for (const { id, takes } of candidates) {
      const costs = takes.map(({ take, flaws }) => flaws + distance(take, pitch))
      const lowest = Math.min(...costs)
      cost += lowest
      chosen.set(id, takes[costs.indexOf(lowest)]!.take)
    }
    if (!best || cost < best.cost) best = { cost, chosen }
  }
  return best?.chosen ?? new Map()
}
