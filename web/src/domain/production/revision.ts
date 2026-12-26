import { abruptness } from '../audio/signal'
import { flaws, isSound, type Take } from './take'

/** What a listener can say about a take. The speech model takes no instructions, so each complaint says which take is better. */
export const COMPLAINTS = {
  slow: 'کند است',
  fast: 'تند است',
  high: 'صدایش زیر است',
  low: 'صدایش بم است',
  noise: 'خش یا نویز دارد',
  cut: 'اول یا آخرش بریده',
  question: 'سؤالی نگفت',
  acting: 'حسش درست نیست',
} as const

export type Complaint = keyof typeof COMPLAINTS

/** Smallest differences that a listener notices: a tenth of the length, and a semitone after the takes have come nearer to each other (`approach`). */
const PACE = 0.1
const PITCH = 2.5

const pitchAbove = (take: Take, other: Take) => (take.traits.pitch ?? 0) - (other.traits.pitch ?? 0)

const REMEDIES: Partial<Record<Complaint, (take: Take, refused: Take) => boolean>> = {
  slow: (take, refused) => take.pace < refused.pace - PACE,
  fast: (take, refused) => take.pace > refused.pace + PACE,
  high: (take, refused) => pitchAbove(refused, take) >= PITCH,
  question: (take, refused) => (take.unasked ?? 0) < (refused.unasked ?? 1),
  low: (take, refused) => pitchAbove(take, refused) >= PITCH,
  // How it ends is not measured: a take that begins as cleanly may be the better one.
  cut: (take, refused) => abruptness(take.audio) <= abruptness(refused.audio),
}

/** The best take that does not have the fault of the refused one, if there is one. */
export function remedy(complaint: Complaint, refused: Take, takes: readonly Take[]): Take | undefined {
  const helps = REMEDIES[complaint] ?? (() => true)
  return takes
    .filter((take) => take.seed !== refused.seed && isSound(take) && helps(take, refused))
    .toSorted((a, b) => flaws(a) - flaws(b))[0]
}
