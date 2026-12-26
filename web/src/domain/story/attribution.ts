import { moodFromDirection, moodFromSpeech, type Mood } from './mood'
import { NARRATOR } from './story'

/** A piece of prose and who says it. */
export interface Utterance {
  speaker: string
  mood: Mood
  text: string
  certain: boolean
}

/** Verbs that announce speech, longest first so that «داد زد» is not read as «زد». */
const SAYING =
  '(?:جواب|پاسخ) داد|(?:داد|فریاد|جیغ|صدا|غر) (?:زد|کشید)|زمزمه کرد|ادامه داد|خواهش کرد|التماس کرد|می‌?گفت|می‌?گه|می‌?گوید|می‌?پرسید|گفت|پرسید|غرید|نالید|خندید'
const SAYING_VERB = new RegExp(`(?<!\\p{L})(?:${SAYING})(?!\\p{L})`, 'u')
/** Words after which the subject of the sentence is over: «پیرزن | با ترس گفت», «گرگ | به پیرزن گفت». */
const SUBJECT_END = /^(?:با|به|از|در|که|رو|را|تا|هم|بلند|آرام|آروم|آهسته|یواش|سریع|زود|خیلی|یهو|ناگهان|دوباره|باز)$/u
const FILLERS = /^(?:و|بعد|سپس|پس|اما|ولی|آن‌وقت|اون‌وقت|یهو|ناگهان|یک‌دفعه|بالاخره|وقتی|اول|آخر|آقا|خانم|خانوم)$/u
const PRONOUNS = /^(?:او|اون|آن|این|وی|خودش|من|ما)$/u
const QUOTE = /«((?:[^«»]|«[^«»]*»)*)»|“([^”]*)”|"([^"\n]*)"/gu
const SENTENCE_END = /[.!?؟…؛\n]/u

export const saysSomething = (text: string) => SAYING_VERB.test(text)

/** The subject of «و پیرزن با ترس گفت»: پیرزن. Nothing if the clause has none («و با ترس گفت»). */
export function subjectOf(clause: string): string | undefined {
  const verb = SAYING_VERB.exec(clause)
  if (!verb) return undefined
  const words = clause.slice(0, verb.index).split(/[\s،,:]+/u).filter(Boolean)
  while (words.length && FILLERS.test(words[0]!)) words.shift()
  const end = words.findIndex((word) => SUBJECT_END.test(word))
  const subject = words.slice(0, end < 0 ? undefined : end)
  if (/^(?:رو|را)$/u.test(words[end] ?? '')) subject.pop() // «کلاغ پنیر رو گذاشت»: the word before «رو» is the object
  if (!subject.length || subject.length > 3 || PRONOUNS.test(subject[0]!)) return undefined
  return subject.join(' ')
}

/** «گرگه» and «گرگ» are one character: the colloquial ه goes when the shorter name is known. */
export function sameCharacter(name: string, known: readonly string[]): string {
  if (known.includes(name)) return name
  return known.find((other) => name === `${other}ه` || other === `${name}ه`) ?? name
}

const lastClause = (text: string) => text.trimEnd().replace(/[:،,]$/u, '').split(SENTENCE_END).at(-1) ?? ''
const firstClause = (text: string) => text.split(SENTENCE_END)[0] ?? ''

/**
 * Splits a paragraph of prose into narration and quoted speech. The speaker is the subject of the verb of saying before the quote
 * («گرگ گفت: «…»»), or right after it («…» گرگ گفت). Without one it is guessed: two characters usually take turns.
 */
export function attribute(prose: string, known: string[], recent: string[]): Utterance[] {
  const said: Utterance[] = []
  const narrate = (text: string) => {
    const words = text.trim().replace(/^[،,.\s]+/u, '')
    if (/\p{L}/u.test(words)) said.push({ speaker: NARRATOR, mood: moodFromSpeech(words) ?? 'neutral', text: words, certain: true })
  }
  let from = 0
  for (const quote of prose.matchAll(QUOTE)) {
    const text = (quote[1] ?? quote[2] ?? quote[3] ?? '').trim()
    const before = prose.slice(from, quote.index)
    const after = prose.slice(quote.index + quote[0].length)
    const leading = lastClause(before)
    const trailing = /^\s*[،,]?\s*[^«“"]*$/u.test(firstClause(after)) ? firstClause(after) : ''
    const introduced = saysSomething(leading)
    // A quote that nobody is said to speak is a title or a word in the narration.
    if (!introduced && !saysSomething(trailing) && !/^\s*$/u.test(before)) continue
    narrate(before)
    const clause = introduced ? leading : trailing
    const subject = subjectOf(clause)
    const speaker = subject ? sameCharacter(subject, known) : recent.at(-2) ?? recent.at(-1) ?? known[0] ?? NARRATOR
    if (!known.includes(speaker) && speaker !== NARRATOR) known.push(speaker)
    const turn = recent.indexOf(speaker)
    if (turn >= 0) recent.splice(turn, 1)
    recent.push(speaker)
    said.push({ speaker, mood: moodFromDirection(clause) ?? moodFromSpeech(text) ?? 'neutral', text, certain: subject !== undefined })
    from = quote.index + quote[0].length
  }
  narrate(prose.slice(from))
  return said
}
