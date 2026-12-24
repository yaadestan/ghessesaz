import { hasNotes, plainText } from './delivery'
import { MOODS, moodFromDirection, moodFromSpeech } from './mood'
import type { PromptWishes } from './promptWishes'
import { LONGEST_LINE, OTHER, SPOKEN } from './scriptForm'

export interface Repair {
  script: string
  /** What was changed, for the user. */
  changes: string[]
}

const PIECE = 150 // letters; as long as the prompt asks for
export const fold = (name: string) => name.replace(/[\u200c\u064b-\u0652\s]/gu, '').replace(/[يى]/gu, 'ی').replace(/ك/gu, 'ک').replace(/[أإآ]/gu, 'ا').replace(/ۀ|هٔ/gu, 'ه')

/** Fear and sorrow with «…», because «!» makes the voice angry. Tags and IPA have none. */
export const calmed = (text: string) =>
  text
    .replace(/[!؟?]*[؟?][!؟?]*/gu, '؟')
    .replace(/\s*(?:…|\.{3,})?\s*!+(?:\s*(?:…|\.{3,}))?/gu, '…')

/** A long line as several, cut only after a sentence and never inside a tag. */
export function pieces(text: string): string[] {
  const sentences = text.match(/(?:\[[^\]]*\]|[^.!؟…[])+(?:\.{3,}|[.!؟…]+)?["»”]?\s*/gu) ?? [text]
  if (sentences.join('') !== text) return [text]
  const made: string[] = []
  for (const sentence of sentences) {
    const last = made.at(-1)
    if (last !== undefined && plainText(last + sentence).length <= PIECE) made[made.length - 1] = last + sentence
    else made.push(sentence)
  }
  return made.map((piece) => piece.trim()).filter(Boolean)
}

/** One spelling for a name that an assistant wrote in several ways: the most frequent one. */
function namesOf(lines: readonly string[]): Map<string, string> {
  const times = new Map<string, number>()
  for (const line of lines) {
    const name = OTHER.test(line) ? undefined : SPOKEN.exec(line)?.[1]
    if (name) times.set(name, (times.get(name) ?? 0) + 1)
  }
  const best = new Map<string, string>()
  for (const [name] of [...times].sort((a, b) => b[1] - a[1])) if (!best.has(fold(name))) best.set(fold(name), name)
  return best
}

/** Puts right what needs no writer in an assistant's script. Everything else stays, letter by letter, for reviewScript to report. */
export function repairScript(script: string, wishes: Pick<PromptWishes, 'performer' | 'sounds'>): Repair {
  const done = new Map<string, number>()
  const count = (what: string) => done.set(what, (done.get(what) ?? 0) + 1)
  const source = script.split('\n')
  const names = namesOf(source.map((line) => line.replaceAll('**', '').trim()))

  const repaired = source.flatMap((raw) => {
    const line = raw.replaceAll('**', '').trim()
    if (wishes.sounds === 'none' && /^[*&](?!\*)/u.test(raw.trim())) return count('صدای صحنه که نخواسته بودی برداشته شد'), []
    const note = /^@\s*([^|(（]+?)(\s*[|(（].*)$/u.exec(line)
    if (note) {
      const name = names.get(fold(note[1]!)) ?? note[1]!
      return name === note[1] ? [raw] : [`@ ${name}${note[2]}`]
    }
    const found = OTHER.test(line) ? undefined : SPOKEN.exec(line)
    if (!found) return [raw]

    let [, name, direction, text] = found as unknown as [string, string, string | undefined, string]
    const known = names.get(fold(name)) ?? name
    if (known !== name) count('نام نقشی که دو جور نوشته شده بود یکی شد')
    name = known

    let mood = direction ? moodFromDirection(direction) : undefined
    if (direction?.trim() && !mood) {
      mood = moodFromSpeech(plainText(text)) ?? 'neutral'
      direction = MOODS[mood]
      count('لحن ناشناخته به نزدیک‌ترین لحن برنامه تبدیل شد')
    }
    if (wishes.performer === 'pokka' && hasNotes(text) && plainText(text)) {
      text = plainText(text)
      count('تگ‌هایی که Pokka نمی‌فهمد برداشته شد')
    }
    if ((mood === 'afraid' || mood === 'sad') && plainText(text).includes('!')) {
      text = calmed(text)
      count('«!» در ترس و غم «…» شد تا صدا عصبانی نشود')
    }
    const parts = plainText(text).length > LONGEST_LINE ? pieces(text) : [text]
    if (parts.length > 1) count('حرف طولانی چند خط شد')
    const made = parts.map((part) => `${name}${direction?.trim() ? ` (${direction.trim()})` : ''}: ${part}`)
    return made.length === 1 && made[0] === line ? [raw] : made
  })
  return { script: repaired.join('\n'), changes: [...done].map(([what, times]) => (times > 1 ? `${what} (${times.toLocaleString('fa-IR')} بار)` : what)) }
}
