import { normalizeCharacters } from '../text/persian'
import { attribute, moodOfClause, sameCharacter, saysSomething, subjectOf } from './attribution'
import { plainText } from './delivery'
import { moodFromDirection, moodFromSpeech, type Mood } from './mood'
import { isNote } from './notes'
import { bareLine, CHAPTER, hasBullet, SCENE, SPOKEN, TITLED } from './scriptForm'
import { isForActors, stageDirection, withoutAsides } from './stageDirection'
import { NARRATOR, type Entry } from './story'

const TAG = /\[([^\]]*)\]/gu
const PAUSE = /^~\s*(\d+(?:\.\d+)?)?$/u
const CUE = /^\*\s*([^|]*?\p{L}[^|]*?)\s*(?:\|\s*(\d+(?:\.\d+)?)\s*)?(?:\|\s*(.+))?$/u
const AMBIENCE = /^&\s*([^|]*?)\s*(?:\|\s*(.+))?$/u
/** A first line of a few words without any punctuation is the story's name, not its first sentence. */
const TITLE = /^[\p{L}\p{M}\u200c ]{2,40}$/u
/** …unless it is how a story begins and the story goes on right after it. */
const OPENING = /^(?:یکی بود|روزی|یه روز|یک روز|در روزگار|سال‌?ها پیش)(?!\p{L})/u
const isTitle = (line: string, next: string) => TITLE.test(line) && (!next || !OPENING.test(line))
/** «سلام» in quotation marks, whole. */
const QUOTED = /^(?:«((?:[^«»]|«[^«»]*»)*)»|“([^”]*)”|"([^"]*)")$/u
const LONGEST_TITLE = 40
const DEFAULT_SECONDS = { pause: 1, cue: 4 }

/** The mood that the tags of a line name. */
const moodOfTags = (text: string): Mood | undefined => [...text.matchAll(TAG)].map(([, inside]) => moodFromDirection(inside!)).find(Boolean)

/** Prose is understood from its sentences, where tags would be in the way; only `[pause:x]` stays, for the splitter. */
const withoutTags = (text: string) => text.replace(TAG, (tag: string, inside: string) => (inside.startsWith('pause:') ? tag : ' ')).replace(/\s+/gu, ' ').trim()

const linesOf = (source: string) => normalizeCharacters(source).split('\n')

const count = (text: string, sign: string) => text.split(sign).length - 1
const isOpen = (text: string) => count(text, '«') > count(text, '»')
const LONGEST_QUOTE = 12 // lines
/** Lines that belong together: a quote that goes on in the next line, and «علی گفت:» with what he says under it. */
function joined(lines: readonly string[]): string[] {
  const made: string[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]!
    if (/:\s*(?:\*\*)?\s*$/u.test(line) && saysSomething(line)) {
      const next = lines[i + 1]?.trim() ? i + 1 : i + 2
      const after = lines[next] ?? ''
      if (/^\s*[«“"]/u.test(after) || (hasBullet(after) && !SPOKEN.test(bareLine(after)))) {
        line = `${line.trimEnd()} ${bareLine(after)}`
        i = next
      }
    }
    if (isOpen(line)) {
      let whole = line
      for (let to = i + 1; to < Math.min(lines.length, i + LONGEST_QUOTE) && lines[to]!.trim() && !SPOKEN.test(bareLine(lines[to]!)); to++) {
        whole += ` ${lines[to]!.trim()}`
        if (isOpen(whole)) continue
        line = whole
        i = to
        break
      }
    }
    made.push(line)
  }
  return made
}

/** Not inside «۱٫۵» and «۱۰:۳۰». */
const SENTENCE_END = /(?<=[!?؟])\s|[…؛\n]|[.:](?!(?<=\p{Nd}.)\p{Nd})/u
/** A name for the story: its title, or the beginning of its first sentence. */
export function titleOf(source: string): string | undefined {
  const first = linesOf(source).map((line) => bareLine(line).replace(/^[#\s`]+/u, '')).find((line) => line && !isNote(line) && !/^[~*&]/u.test(line) && !stageDirection(line) && !SCENE.test(line) && !isForActors(line))
  if (!first) return undefined
  const sentence = (SPOKEN.exec(first)?.[3] ?? first).replace(TAG, ' ').replace(/[«»“”"]/gu, '').trim().split(SENTENCE_END)[0]!.trim()
  if (sentence.length <= LONGEST_TITLE) return sentence || undefined
  return sentence.slice(0, LONGEST_TITLE + 1).replace(/[،\s]+\S*$/u, '')
}

/**
 * Reads a story in either form, line by line:
 *
 * - a script: «گرگ: سلام», «پیرزن (ترسیده): [gasps] کمک!» (tags stay for the actor), `~ 1.5` (a pause), `* در | 3 | door creaks` (a sound),
 *   `& جنگل | quiet forest` (a background from here on), `&` (no background from here on), `# …` (a comment); `@ …` and `% …` are for `parseNotes`;
 *   a pause or a sound may also stand alone in brackets, as in a play: «(مکث)», «[صدای در]»;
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

  const written = joined(linesOf(source))
  const all = written.map(bareLine)
  const lines = all.filter(Boolean)
  const first = all.findIndex(Boolean)
  if (lines.length > 1 && !hasBullet(written[first]!) && isTitle(lines[0]!, all[first + 1]!)) lines.shift()
  const before = Map.groupBy(lines, (line) => SPOKEN.exec(line)?.[1]!.trim())
  /** Words in quotation marks after a colon are of a script when a name stands before it, and not «پیرزن با خودش فکر کرد: «…»». */
  const isName = (name: string, direction?: string) => !saysSomething(name) && (direction !== undefined || !name.includes(' ') || known.includes(name) || before.get(name)!.length > 1)

  for (const line of lines) {
    if (/^(?:#|```)/u.test(line) || isNote(line) || SCENE.test(line) || TITLED.test(line) || isForActors(line)) continue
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
    const stage = stageDirection(line)
    if (stage) {
      entries.push({ ...stage, id: newId() })
      continue
    }
    const named = SPOKEN.exec(line)
    if (named && !CHAPTER.test(named[1]!.trim()) && (!/^[«“"]/u.test(named[3]!) || isName(named[1]!.trim(), named[2]))) {
      const [, name, direction = '', rest] = named as unknown as [string, string, string | undefined, string]
      const quote = QUOTED.exec(rest.trim())
      const { text: words, mood: aside } = withoutAsides((quote?.[1] ?? quote?.[2] ?? quote?.[3] ?? rest).trim())
      const mood = moodOfTags(words) ?? aside
      if (saysSomething(name)) {
        // «پیرزن با ترس گفت: کمک!» without quotation marks
        const subject = subjectOf(name)
        const speaker = subject ? sameCharacter(subject, known) : recent.at(-2) ?? recent.at(-1) ?? NARRATOR
        if (!known.includes(speaker)) known.push(speaker)
        recent.push(speaker)
        speak(NARRATOR, 'neutral', `${name}:`, true)
        speak(speaker, moodOfClause(name, [speaker, ...known]) ?? mood ?? moodFromSpeech(words) ?? 'neutral', words, subject !== undefined)
        continue
      }
      const speaker = sameCharacter(name.trim(), known)
      if (!known.includes(speaker)) known.push(speaker)
      const guessed = speaker === NARRATOR ? undefined : moodFromSpeech(words)
      speak(speaker, moodFromDirection(direction) ?? mood ?? guessed ?? 'neutral', words, true)
      continue
    }
    const { text, mood: aside } = withoutAsides(line)
    const mood = moodOfTags(text) ?? aside
    for (const said of attribute(withoutTags(text), known, recent)) speak(said.speaker, mood ?? said.mood, said.text, said.certain)
  }
  return entries
}
