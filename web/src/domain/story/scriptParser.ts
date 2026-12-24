import { normalizeCharacters } from '../text/persian'
import { attribute, sameCharacter, saysSomething, subjectOf } from './attribution'
import { moodFromDirection, moodFromSpeech, type Mood } from './mood'
import { NARRATOR, type Entry } from './story'

const NAMED = /^([^:«»"“”.!?؟…]{1,40}?)\s*(?:[(（]([^)）]*)[)）])?\s*:\s*(.+)$/u
const TAG = /\[([^\]]*)\]/gu
const PAUSE = /^~\s*(\d+(?:\.\d+)?)?$/u
const CUE = /^\*\s*([^|]+?)\s*(?:\|\s*(\d+(?:\.\d+)?))?$/u
const DEFAULT_SECONDS = { pause: 1, cue: 4 }

/** `[pause:x]` is kept for the splitter; other tags only colour the text and are not read out. */
function takeTags(text: string): { words: string; mood?: Mood } {
  const moods: (Mood | undefined)[] = []
  const words = text.replace(TAG, (tag: string, inside: string) => {
    if (/^pause:/.test(inside)) return tag
    if (!/pronounced/.test(inside)) moods.push(moodFromDirection(inside))
    return ' '
  })
  return { words: words.replace(/\s+/gu, ' ').trim(), mood: moods.find(Boolean) }
}

/**
 * Reads a story in either form, line by line:
 *
 * - a script: «گرگ: سلام», «پیرزن (ترسیده): کمک!», `~ 1.5` (a pause), `* در | 3` (a sound), `# …` (a comment);
 * - prose: «گرگ با عصبانیت گفت: «وایسا!»», where speakers and moods are worked out from the sentence.
 */
export function parseScript(source: string, newId: () => string): Entry[] {
  const entries: Entry[] = []
  const known: string[] = []
  const recent: string[] = []

  const speak = (speaker: string, mood: Mood, text: string, certain: boolean) => {
    text.split(/\[pause:(\d+(?:\.\d+)?)\]/u).forEach((part, index) => {
      if (index % 2) entries.push({ kind: 'pause', id: newId(), seconds: Number(part) })
      else if (/[\p{L}\d]/u.test(part)) entries.push({ kind: 'speech', id: newId(), speaker, mood, text: part.trim(), certain })
    })
  }

  for (const raw of normalizeCharacters(source).split('\n')) {
    const line = raw.replaceAll('**', '').trim() // chat assistants like bold names
    if (!line || line.startsWith('#') || line.startsWith('```')) continue
    const pause = PAUSE.exec(line)
    if (pause) {
      entries.push({ kind: 'pause', id: newId(), seconds: Number(pause[1] ?? DEFAULT_SECONDS.pause) })
      continue
    }
    const cue = CUE.exec(line)
    if (cue) {
      entries.push({ kind: 'cue', id: newId(), label: cue[1]!, seconds: Number(cue[2] ?? DEFAULT_SECONDS.cue) })
      continue
    }
    const named = NAMED.exec(line)
    if (named && !/[«“"]/u.test(line.slice(0, line.indexOf(':') + 3))) {
      const [, name, direction = '', rest] = named as unknown as [string, string, string | undefined, string]
      const { words, mood } = takeTags(rest)
      if (saysSomething(name)) {
        // «پیرزن با ترس گفت: کمک!» without quotation marks
        const subject = subjectOf(name)
        const speaker = subject ? sameCharacter(subject, known) : recent.at(-2) ?? recent.at(-1) ?? NARRATOR
        if (!known.includes(speaker)) known.push(speaker)
        recent.push(speaker)
        speak(NARRATOR, 'neutral', `${name}:`, true)
        speak(speaker, moodFromDirection(name) ?? moodFromSpeech(words) ?? 'neutral', words, subject !== undefined)
        continue
      }
      const speaker = sameCharacter(name.trim(), known)
      if (!known.includes(speaker)) known.push(speaker)
      const guessed = speaker === NARRATOR ? undefined : moodFromSpeech(words)
      speak(speaker, moodFromDirection(direction) ?? mood ?? guessed ?? 'neutral', words, true)
      continue
    }
    const { words, mood } = takeTags(line)
    for (const said of attribute(words, known, recent)) speak(said.speaker, mood ?? said.mood, said.text, said.certain)
  }
  return entries
}
