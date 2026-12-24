import { takeKey } from '@/application/project'
import { endingOf } from '@/domain/audio/ending'
import { plainText } from '@/domain/story/delivery'
import type { Segment } from '@/domain/production/segment'
import type { Take } from '@/domain/production/take'
import { passageAt } from '@/domain/text/passage'
import { usePronunciation } from './stores/pronunciation'
import { useStory } from './stores/story'
import { useStudio } from './stores/studio'

export interface Drawn {
  segment: Segment
  take: Take
  word: string
  nth: number
  /** Only the «ـِ» at its end. */
  ending?: boolean
}

const pacesOf = ({ id }: Segment) => useStory().project.edits[id]?.paces ?? []
const own = ({ segment, take, word, nth, ending = false }: Drawn) =>
  pacesOf(segment).find((pace) => pace.take === takeKey(take) && pace.words === word && pace.nth === nth && (pace.ending ?? false) === ending)

/** How much a word, or its ending, is drawn out now. */
export const drawnBy = (drawn: Drawn) => own(drawn)?.by ?? 1

/** Draws a word out in the sound that is there. @returns whether the word was found in it. */
export async function drawOut(drawn: Drawn, by: number): Promise<boolean> {
  const { segment, take, word, nth, ending } = drawn
  const passage = passageAt(plainText(segment.text), word, nth)
  if (!passage) return false
  const known = own(drawn)
  const found = known ? ([known.from, known.to] as const) : by === 1 ? undefined : await usePronunciation().locate(passage, take.audio)
  const place = found && ending && !known ? endingOf(take.audio, ...found) : found
  if (!place) return by === 1
  const others = pacesOf(segment).filter((pace) => pace !== known)
  await useStudio().edit(segment.id, { paces: by === 1 ? others : [...others, { take: takeKey(take), words: word, nth, from: place[0], to: place[1], by, ...(ending && { ending }) }] })
  return true
}
