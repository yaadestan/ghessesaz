import { refusedWords } from '../casting/voiceBrief'
import { misreadWords } from '../text/lexicon'
import { hasNotes, plainText } from './delivery'
import { MOODS, moodFromDirection } from './mood'
import { isGoodNote, isNote, MUSIC_PLACES, parseNotes } from './notes'
import { LONGEST_LINE, OTHER, SPOKEN } from './scriptForm'
import { parseScript } from './scriptParser'
import { wantsIntro, wantsOutro, WORDS_A_MINUTE, type PromptWishes } from './promptWishes'
import { charactersOf, isSpeech, moodsOf, NARRATOR } from './story'

/** Something in an assistant's answer that would go wrong later: for the user, and for the assistant that should correct it. */
export interface Flaw {
  /** Which rule of one line it breaks; nothing for what is about the whole script. */
  kind?: LineKind
  text: string
  /** The same in English, for the assistant. */
  request: string
}

const MOST_CHARACTERS = 8
const LATIN = /[A-Za-z]/

export type LineKind = 'mood' | 'long' | 'shout' | 'latin' | 'bracket' | 'tags'

/** A spoken line as the rules see it; `mood` is what stands in the brackets, as written. */
export interface Said {
  mood?: string
  text: string
}

/** What can be wrong with one line by itself, in the order it is told. */
export const LINE_RULES: readonly { kind: LineKind; only?: 'pokka'; breaks: (said: Said) => boolean; text: string; request: string }[] = [
  { kind: 'mood', breaks: ({ mood }) => Boolean(mood) && !moodFromDirection(mood!), text: 'لحن این خط‌ها شناخته نشد', request: `The mood in these lines is not one of ${Object.values(MOODS).join('، ')}` },
  { kind: 'long', breaks: ({ text }) => plainText(text).length > LONGEST_LINE, text: 'این حرف‌ها طولانی‌اند و بهتر است دو خط شوند', request: 'These lines are too long; split each into two lines of the same speaker' },
  { kind: 'shout', breaks: ({ mood, text }) => ['afraid', 'sad'].includes(moodFromDirection(mood ?? '') ?? '') && plainText(text).includes('!'), text: 'علامت «!» ترس و غم را عصبانی می‌کند', request: 'Afraid and sad lines must use «…» and no «!»' },
  { kind: 'latin', breaks: ({ text }) => LATIN.test(plainText(text)), text: 'این خط‌ها حروف لاتین دارند', request: 'These lines have Latin letters outside tags and IPA; write the words in Persian' },
  { kind: 'bracket', breaks: ({ text }) => (text.match(/\[/g)?.length ?? 0) !== (text.match(/\]/g)?.length ?? 0), text: 'کروشهٔ یک تگ باز یا بسته نشده است', request: 'A tag in these lines has an unmatched bracket' },
  { kind: 'tags', only: 'pokka', breaks: ({ text }) => hasNotes(text), text: 'Pokka تگ نمی‌فهمد', request: 'Remove the square-bracket tags and IPA from these lines' },
]

const linesOf = (script: string) => script.split('\n').map((line) => line.replaceAll('**', '').trim()).filter(Boolean)
const quoted = (line: string) => `«${line.length > 45 ? `${line.slice(0, 45)}…` : line}»`

export const spokenWords = (script: string) => {
  let id = 0
  return parseScript(script, () => String(id++)).filter(isSpeech).reduce((sum, { text }) => sum + plainText(text).split(/\s+/u).filter(Boolean).length, 0)
}

/** Whether there is any line of the form «name: words». */
export const isScript = (text: string) => text.split('\n').some((line) => !OTHER.test(line.trim()) && SPOKEN.test(line.replaceAll('**', '').trim()))

/** Compares an assistant's answer with what the prompt asked for. */
export function reviewScript(script: string, wishes: PromptWishes): Flaw[] {
  let id = 0
  const entries = parseScript(script, () => String(id++))
  const spoken = entries.filter(isSpeech)
  const lines = linesOf(script)
  const dialogue = lines.flatMap((line) => {
    const found = OTHER.test(line) ? undefined : SPOKEN.exec(line)
    return found ? [{ line, mood: found[2]?.trim(), text: found[3]! }] : []
  })
  if (!dialogue.length) {
    return [{ text: 'این جواب فیلم‌نامه نیست؛ هیچ خطی به شکل «نام: حرف» ندارد.', request: 'The answer is not in the script format. Every spoken line must be "Name (mood): text".' }]
  }

  const flaws: Flaw[] = []
  const notes = parseNotes(script, charactersOf(entries))
  const each = (found: string[], text: string, request: string, kind?: LineKind) => {
    if (found.length) flaws.push({ ...(kind && { kind }), text: `${text}: ${found.slice(0, 3).map(quoted).join('، ')}${found.length > 3 ? ' و …' : ''}`, request: `${request}: ${found.map(quoted).join(' ')}` })
  }
  const first = spoken[0]!
  const last = spoken.at(-1)!

  each(lines.filter((line) => (isNote(line) ? !isGoodNote(line) : !OTHER.test(line) && !SPOKEN.test(line))), 'این خط‌ها شکل درستی ندارند', 'These lines have none of the allowed forms')
  for (const rule of LINE_RULES) if (!rule.only || rule.only === wishes.performer) each(dialogue.filter(rule.breaks).map(({ line }) => line), rule.text, rule.request, rule.kind)

  if (wishes.performer === 'pokka') {
    each([...new Set(dialogue.flatMap(({ text }) => misreadWords(text).map(({ word }) => word)))], 'Pokka این کلمه‌ها را درست نمی‌گوید', 'The voice cannot pronounce these words; replace them')
  } else if (!dialogue.some(({ text }) => /\[[^\]]+\]/.test(text))) {
    flaws.push({ text: 'هیچ تگ بازی‌ای نگذاشته است.', request: 'There are no acting tags. Add fitting tags in square brackets, as described under ACTING TAGS.' })
  }

  const characters = charactersOf(entries)
  const most = wishes.cast ? wishes.cast + 1 : MOST_CHARACTERS // with the narrator
  if (characters.length > most) flaws.push({ text: `نقش‌ها زیادند (${characters.join('، ')}). شاید یک نقش با دو نام آمده باشد.`, request: `There are too many speakers (${characters.join('، ')}). Use one spelling for each character and at most ${most - 1} besides ${NARRATOR}.` })
  if (wantsIntro(wishes) && wishes.intro !== 'scene' && first.speaker !== NARRATOR) flaws.push({ text: 'شروع برنامه را ننوشته است.', request: `The intro by ${NARRATOR} is missing.` })
  if (wantsOutro(wishes) && last.speaker !== NARRATOR) flaws.push({ text: 'پایان و جمع‌بندی را ننوشته است.', request: `The closing part by ${NARRATOR} is missing.` })
  if (wishes.sounds === 'none' && entries.some(({ kind }) => kind === 'cue' || kind === 'ambience')) flaws.push({ text: 'صدای صحنه گذاشته، با این که نخواسته بودی.', request: 'Remove all * and & lines.' })
  each(entries.flatMap((entry) => ((entry.kind === 'cue' || (entry.kind === 'ambience' && entry.label)) && !entry.prompt ? [entry.label] : [])), 'این صداها توضیح انگلیسی برای ساخته‌شدن ندارند', 'These sounds have no English description after the second |')

  if (wishes.voices) {
    const voiceless = characters.filter((name) => !notes.voices[name]?.description)
    if (voiceless.length) flaws.push({ text: `توصیف صدا ندارند: ${voiceless.join('، ')}`, request: `These speakers have no "@ name | description" line at the end: ${voiceless.join('، ')}` })
    each(characters.filter((name) => refusedWords(notes.voices[name]?.description ?? '').length), 'ElevenLabs توصیف صدای کودک را نمی‌پذیرد؛ این نقش‌ها باید گویندهٔ بزرگسال داشته باشند', 'The voice maker refuses descriptions of young voices. In the "@ name | description" lines of these characters describe an adult actor, without a young age or words like childlike, girl or boy')
    const unsaid = characters.flatMap((name) => [...new Set(['neutral' as const, ...moodsOf(entries, name)])].filter((mood) => !notes.voices[name]?.lines[mood]).map((mood) => `${name} (${MOODS[mood]})`))
    if (unsaid.length) flaws.push({ text: `متن نمونه‌صدا ندارند: ${unsaid.slice(0, 4).join('، ')}${unsaid.length > 4 ? ' و …' : ''}`, request: `These have no "@ name (mood) | sample text" line at the end: ${unsaid.join('، ')}` })
  }
  if (wishes.music && !Object.keys(notes.music).length) flaws.push({ text: 'آهنگی توصیف نکرده است.', request: `The music is missing. Add the % lines for ${Object.values(MUSIC_PLACES).join('، ')} at the end.` })

  if (wishes.minutes) {
    const words = spokenWords(script)
    const target = wishes.minutes * WORDS_A_MINUTE
    if (words < target * 0.75 || words > target * 1.3) {
      flaws.push({ text: `حدود ${(words / WORDS_A_MINUTE).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} دقیقه می‌شود، نه ${wishes.minutes.toLocaleString('fa-IR')} دقیقه.`, request: `It has ${words} spoken words but should have about ${target}. ${words < target ? 'Let the scenes play out more fully' : 'Tighten it'} without changing the plot.` })
    }
  }
  return flaws
}

/** What to tell the assistant so that it corrects its own script. It still has the first prompt in the conversation. */
export const correctionPrompt = (flaws: readonly Flaw[]) => `Your script needs these corrections:
${flaws.map(({ request }) => `- ${request}`).join('\n')}

Correct them and keep everything else as it is. All rules of my first message still hold. Answer with the whole corrected script only, in one code block.`
