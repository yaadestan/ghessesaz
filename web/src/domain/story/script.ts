import { movedSpots, spotsIn } from '../text/lexicon'
import { normalizeCharacters } from '../text/persian'
import type { Mood } from './mood'
import { isSpeech, NARRATOR, type Entry, type Speech } from './story'

/** Changes to the script as a list of entries. Each returns a new list, so that a change can be undone. */
type Script = readonly Entry[]

export const insertAfter = (script: Script, id: string | undefined, ...added: Entry[]): Entry[] => script.toSpliced(id === undefined ? 0 : script.findIndex((entry) => entry.id === id) + 1, 0, ...added)

export const change = (script: Script, id: string, by: Partial<Entry>): Entry[] => script.map((entry) => {
    if (entry.id !== id) return entry
    const changed = { ...entry, ...by, ...('text' in by && { text: normalizeCharacters(by.text!) }) } as Entry
    return isSpeech(entry) && isSpeech(changed) && entry.said && changed.text !== entry.text ? { ...changed, said: movedSpots(entry.text, changed.text, entry.said) } : changed
  })

/** A piece of a line, trimmed, with the sounds that its words were given. */
const pieceOf = ({ text, said }: Speech, from: number, to?: number): Pick<Speech, 'text' | 'said'> => ({ text: text.slice(from, to).trim(), ...(said && { said: spotsIn(text, said, from, to) }) })

/** Entries that were read again, with what is known about those that were there before: their ids, and what the text cannot say. */
export function recognised(before: Script, now: Script): Entry[] {
  const nameOf = (entry: Entry) => [entry.kind, isSpeech(entry) ? `${entry.speaker}|${entry.text}` : entry.kind === 'pause' ? '' : `${entry.label}|${entry.prompt ?? ''}`].join('|')
  const left = Map.groupBy(before, nameOf)
  return now.map((entry) => {
    const old = left.get(nameOf(entry))?.shift()
    if (!old) return entry
    return { ...entry, id: old.id, ...(isSpeech(old) && old.said && { said: old.said }), ...('overlap' in old && old.overlap && { overlap: old.overlap }) } as Entry
  })
}

export const without = (script: Script, id: string): Entry[] => script.filter((entry) => entry.id !== id)

/** Puts an entry before another one, or at the end. */
export function move(script: Script, id: string, before: string | undefined): Entry[] {
  const moved = script.find((entry) => entry.id === id)
  if (!moved || id === before) return [...script]
  const rest = without(script, id)
  const at = rest.findIndex((entry) => entry.id === before)
  return rest.toSpliced(at < 0 ? rest.length : at, 0, moved)
}

/** One place up (-1) or down (1). */
export function shift(script: Script, id: string, by: -1 | 1): Entry[] {
  const at = script.findIndex((entry) => entry.id === id)
  const to = at + by
  return at < 0 || to < 0 || to >= script.length ? [...script] : script.toSpliced(at, 1).toSpliced(to, 0, script[at]!)
}

/** A piece that follows the start of its line does not begin over anything. */
const after = ({ overlap: _, ...line }: Speech): Speech => line

/** The line ends where the cursor is, and the rest becomes a line of the same speaker. */
export function split(script: Script, id: string, at: number, newId: string): Entry[] {
  const line = script.find((entry) => entry.id === id)
  if (!line || !isSpeech(line)) return [...script]
  const [first, second] = [pieceOf(line, 0, at), pieceOf(line, at)]
  return first.text && second.text ? script.flatMap((entry) => (entry === line ? [{ ...line, ...first }, after({ ...line, ...second, id: newId })] : [entry])) : [...script]
}

/** A new line after another one: the answer of whoever spoke before, as in a dialogue. */
export function reply(script: Script, id: string | undefined, newId: string): Speech {
  const until = id === undefined ? [] : script.slice(0, script.findIndex((entry) => entry.id === id) + 1)
  const spoken = until.filter(isSpeech)
  const last = spoken.at(-1)?.speaker
  const speaker = spoken.findLast((line) => line.speaker !== last)?.speaker ?? last ?? NARRATOR
  return { kind: 'speech', id: newId, speaker, mood: 'neutral' satisfies Mood, text: '', certain: true }
}

/** Part of a line becomes a line of its own, said by someone else or in another mood; what is around it stays as it was. `ids` are for the new lines. */
export function carve(script: Script, id: string, from: number, to: number, by: Partial<Speech>, ids: readonly [string, string]): Entry[] {
  const line = script.find((entry) => entry.id === id)
  if (!line || !isSpeech(line)) return [...script]
  const parts = [pieceOf(line, 0, from), pieceOf(line, from, to), pieceOf(line, to)]
  if (!parts[1]!.text) return [...script]
  const free = [id, ...ids]
  const lines = parts
    .flatMap((part, i): Speech[] => (/[\p{L}\d]/u.test(part.text) ? [{ ...line, ...part, ...(i === 1 && by), id: free.shift()! }] : []))
    .map((piece, i) => (i ? after(piece) : piece))
  const at = script.indexOf(line)
  return script.toSpliced(at, 1, ...lines)
}
