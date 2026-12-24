import { MOODS, type Mood } from './mood'
import { NARRATOR } from './story'

/** Marks in the written story: «گرگ (عصبانی): وایسا!». They are put there for the user, who need not know how they are written. */
const HEAD = /^\s*(?:([^:«»"“”.!?؟…()#~*&@%]{1,40}?)\s*(?:\(([^)]*)\))?\s*:\s*)?(.*)$/u

export interface Marks {
  speaker?: string
  mood?: Mood
}

const marked = (speaker: string, mood: string | undefined, words: string) => `${speaker}${mood && mood !== MOODS.neutral ? ` (${mood})` : ''}: ${words}`

function markLine(line: string, { speaker, mood }: Marks): string {
  if (!line.trim() || /^\s*[#~*&@%]/u.test(line)) return line
  const [, who, how, words = ''] = HEAD.exec(line) ?? [undefined, undefined, undefined, line]
  return marked(speaker ?? who ?? NARRATOR, mood ? MOODS[mood] : how, words)
}

export interface Selection {
  text: string
  from: number
  to: number
}

/** Marks the lines of a selection. When only part of a line is selected, that part becomes a line of its own. */
export function mark({ text, from, to }: Selection, by: Marks): Selection {
  const start = text.lastIndexOf('\n', from - 1) + 1
  const end = (text.indexOf('\n', to) + text.length + 1) % (text.length + 1) || text.length
  const chosen = text.slice(from, to).trim()
  const line = text.slice(start, end)
  let made: string
  if (chosen && !chosen.includes('\n') && chosen !== line.trim()) {
    const [, who] = HEAD.exec(line) ?? []
    const rest = (words: string) => (/[\p{L}\d]/u.test(words) ? [words.trim()] : [])
    const after = rest(text.slice(to, end)).map((words) => (who ? marked(who, HEAD.exec(line)?.[2], words) : words))
    const before = rest(text.slice(start, from)).filter((words) => !/^[^:]*:$/u.test(words))
    made = [...before, marked(by.speaker ?? who ?? NARRATOR, by.mood && MOODS[by.mood], chosen), ...after].join('\n')
  } else made = line.split('\n').map((one) => markLine(one, by)).join('\n')
  return { text: text.slice(0, start) + made + text.slice(end), from: start, to: start + made.length }
}

/** Puts a line of its own after the line of the cursor. */
export function addLine({ text, to }: Selection, line: string): Selection {
  const end = text.indexOf('\n', to) < 0 ? text.length : text.indexOf('\n', to)
  const before = text.slice(0, end)
  const added = `${before && '\n'}${line}`
  return { text: before + added + text.slice(end), from: end + added.length, to: end + added.length }
}
