import { timesIn, type Spot } from '../text/lexicon'
import { spokenNumbers } from '../text/persian'
import type { Mood } from '../story/mood'
import { plainText } from '../story/delivery'
import { isSpeech, type Entry, type Overlap, type Speech } from '../story/story'

/** Lines that are spoken in one breath of the model. The room and the pitch change where two generations meet, so a turn is not cut. */
export interface Segment {
  id: string
  speaker: string
  mood: Mood
  text: string
  lineIds: string[]
  /** Words that are said in another way in one place of the text. */
  said?: Spot[]
  /** Of its first line. */
  overlap?: Overlap
}

const LONGEST_TURN = 150 // letters

/**
 * The speech model takes its feeling from punctuation too: with «!» a frightened line sounds angry, and drawn-out vowels sound coy.
 * Fear and sadness get hesitation instead.
 */
export function spokenText(text: string, mood: Mood): string {
  const words = spokenNumbers(text)
  if (mood !== 'afraid' && mood !== 'sad') return words
  return words.replace(/\s*[!،]+/gu, '…').replace(/…{2,}/gu, '…')
}

const joins = (segment: Segment, line: Speech) =>
  segment.speaker === line.speaker && segment.mood === line.mood && plainText(segment.text).length + plainText(line.text).length < LONGEST_TURN

/** The id says what is spoken, so a take stays valid until the text, the mood or the speaker changes. */
const identify = (segment: Omit<Segment, 'id'>): Segment => ({ ...segment, id: `${segment.lineIds[0]}|${segment.speaker}|${segment.mood}|${segment.text}` })

export type Beat = Segment | Exclude<Entry, Speech>
export const isSegment = (beat: Beat): beat is Segment => !('kind' in beat)

/** The story as a sequence of segments, pauses and sounds. */
export function beatsOf(entries: readonly Entry[]): Beat[] {
  const beats: Beat[] = []
  for (const entry of entries) {
    const last = beats.at(-1)
    if (!isSpeech(entry)) beats.push(entry)
    else if (last && isSegment(last) && joins(last, entry)) {
      const said = [...(last.said ?? []), ...(entry.said ?? []).map((spot) => ({ ...spot, nth: spot.nth + timesIn(last.text, spot.word) }))]
      beats[beats.length - 1] = identify({ ...last, ...(said.length && { said }), text: `${last.text} ${entry.text}`, lineIds: [...last.lineIds, entry.id] })
    } else beats.push(identify({ speaker: entry.speaker, mood: entry.mood, text: entry.text, lineIds: [entry.id], ...(entry.said?.length && { said: entry.said }), ...(entry.overlap && { overlap: entry.overlap }) }))
  }
  return beats
}

export const segmentsOf = (entries: readonly Entry[]) => beatsOf(entries).filter(isSegment)
