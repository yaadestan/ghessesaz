import { normalizeCharacters } from '../text/persian'
import { attribute, sameCharacter, saysSomething, subjectOf } from './attribution'
import { plainText } from './delivery'
import { moodFromDirection, moodFromSpeech, type Mood } from './mood'
import { isNote } from './notes'
import { NARRATOR, type Entry } from './story'

const NAMED = /^([^:«»"“”.!?؟…]{1,40}?)\s*(?:[(（]([^)）]*)[)）])?\s*:\s*(.+)$/u
const TAG = /\[([^\]]*)\]/gu
const PAUSE = /^~\s*(\d+(?:\.\d+)?)?$/u
const CUE = /^\*\s*([^|]+?)\s*(?:\|\s*(\d+(?:\.\d+)?)\s*)?(?:\|\s*(.+))?$/u
const AMBIENCE = /^&\s*([^|]*?)\s*(?:\|\s*(.+))?$/u
/** A first line of a few words without any punctuation is the story's name, not its first sentence. */
const TITLE = /^[\p{L}\p{M}\u200c ]{2,40}$/u
const DEFAULT_SECONDS = { pause: 1, cue: 4 }

/** The mood that the tags of a line name. */
const moodOfTags = (text: string): Mood | undefined => [...text.matchAll(TAG)].map(([, inside]) => moodFromDirection(inside!)).find(Boolean)

/** Prose is understood from its sentences, where tags would be in the way; only `[pause:x]` stays, for the splitter. */
const withoutTags = (text: string) => text.replace(TAG, (tag: string, inside: string) => (inside.startsWith('pause:') ? tag : ' ')).replace(/\s+/gu, ' ').trim()

/**
 * Reads a story in either form, line by line:
 *
 * - a script: «گرگ: سلام», «پیرزن (ترسیده): [gasps] کمک!» (tags stay for the actor), `~ 1.5` (a pause), `* در | 3 | door creaks` (a sound),
 *   `& جنگل | quiet forest` (a background from here on), `&` (no background from here on), `# …` (a comment); `@ …` and `% …` are for `parseNotes`;
 * - prose: «گرگ با عصبانیت گفت: «وایسا!»», where speakers and moods are worked out from the sentence.
 */
export function parseScript(source: string, newId: () => string): Entry[] {
  const entries: Entry[] = []
  const known: string[] = []
  const recent: string[] = []

  const speak = (speaker: string, mood: Mood, text: string, certain: boolean) => {
    text.split(/\[pause:(\d+(?:\.\d+)?)\]/u).forEach((part, index) => {
      if (index % 2) entries.push({ kind: 'pause', id: newId(), seconds: Number(part) })
      else if (/[\p{L}\d]/u.test(plainText(part))) entries.push({ kind: 'speech', id: newId(), speaker, mood, text: part.trim(), certain })
    })
  }

  const lines = normalizeCharacters(source).split('\n').map((line) => line.replaceAll('**', '').trim()).filter(Boolean) // chat assistants like bold names
  if (lines.length > 1 && TITLE.test(lines[0]!)) lines.shift()

  for (const line of lines) {
    if (/^(?:#|```)/u.test(line) || isNote(line)) continue
    const pause = PAUSE.exec(line)
    if (pause) {
      entries.push({ kind: 'pause', id: newId(), seconds: Number(pause[1] ?? DEFAULT_SECONDS.pause) })
      continue
    }
    const cue = CUE.exec(line)
    if (cue) {
      entries.push({ kind: 'cue', id: newId(), label: cue[1]!, seconds: Number(cue[2] ?? DEFAULT_SECONDS.cue), ...(cue[3] && { prompt: cue[3] }) })
      continue
    }
    const ambience = AMBIENCE.exec(line)
    if (ambience) {
      entries.push({ kind: 'ambience', id: newId(), label: ambience[1]!, ...(ambience[2] && { prompt: ambience[2] }) })
      continue
    }
    const named = NAMED.exec(line)
    if (named && !/[«“"]/u.test(line.slice(0, line.indexOf(':') + 3))) {
      const [, name, direction = '', rest] = named as unknown as [string, string, string | undefined, string]
      const words = rest.trim()
      const mood = moodOfTags(words)
      if (saysSomething(name)) {
        // «پیرزن با ترس گفت: کمک!» without quotation marks
        const subject = subjectOf(name)
        const speaker = subject ? sameCharacter(subject, known) : recent.at(-2) ?? recent.at(-1) ?? NARRATOR
        if (!known.includes(speaker)) known.push(speaker)
        recent.push(speaker)
        speak(NARRATOR, 'neutral', `${name}:`, true)
        speak(speaker, moodFromDirection(name) ?? mood ?? moodFromSpeech(words) ?? 'neutral', words, subject !== undefined)
        continue
      }
      const speaker = sameCharacter(name.trim(), known)
      if (!known.includes(speaker)) known.push(speaker)
      const guessed = speaker === NARRATOR ? undefined : moodFromSpeech(words)
      speak(speaker, moodFromDirection(direction) ?? mood ?? guessed ?? 'neutral', words, true)
      continue
    }
    const mood = moodOfTags(line)
    for (const said of attribute(withoutTags(line), known, recent)) speak(said.speaker, mood ?? said.mood, said.text, said.certain)
  }
  return entries
}
