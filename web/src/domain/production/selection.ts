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

const distance = (take: Take, pitch: number) => (take.traits.pitch === undefined ? 0 : Math.abs(take.traits.pitch - pitch))

/**
 * Chooses one take for every segment of ONE voice (a character with one clip). With the same clip and sentence the model's pitch
 * wanders by half an octave from seed to seed, so the best takes one by one do not sound like one person. Every pitch that occurs is
 * tried as the common one, and the one with the least total cost wins.
 */
export function chooseTakes(voice: readonly Candidates[]): Map<string, Take> {
  const candidates = voice.filter((c) => c.takes.length).map((c) => ({ id: c.segmentId, takes: allowed(c) }))
  const pitches = candidates.flatMap((c) => c.takes.map((take) => take.traits.pitch)).filter((pitch) => pitch !== undefined)
  let best: { cost: number; chosen: Map<string, Take> } | undefined
  for (const pitch of pitches.length ? new Set(pitches) : [0]) {
    const chosen = new Map<string, Take>()
    let cost = 0
    for (const { id, takes } of candidates) {
      const costs = takes.map((take) => flaws(take) + distance(take, pitch))
      const lowest = Math.min(...costs)
      cost += lowest
      chosen.set(id, takes[costs.indexOf(lowest)]!)
    }
    if (!best || cost < best.cost) best = { cost, chosen }
  }
  return best?.chosen ?? new Map()
}
