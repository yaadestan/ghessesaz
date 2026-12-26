/**
 * Every fault of a story that rules can see, each at its line with a correction to propose, and a list of what only a reader can judge.
 * The rules of a single line are those of scriptReview.ts; what corrects them is what scriptRepair.ts does.
 */
import { conceptsIn } from '../library/soundWords'
import { misreadWords, respell } from '../text/lexicon'
import { foldName, letters } from '../text/persian'
import { plainText, type PerformerName } from './delivery'
import { MOODS, moodFromSpeech, type Mood } from './mood'
import { calmed, pieces } from './scriptRepair'
import { LINE_RULES, reviewScript } from './scriptReview'
import { DEFAULT_WISHES, type PromptWishes } from './promptWishes'
import { charactersOf, isSpeech, NARRATOR, type Entry } from './story'
import { SOUND_PLOT } from './storyCheck'

export type Severity = 'error' | 'warning' | 'hint'

/** A proposed correction, in the form of an operation that changes the script. */
export type Fix =
  | { op: 'set'; id: string; expect?: string; text?: string; mood?: Mood; seconds?: number }
  | { op: 'split'; id: string; expect?: string; at_words: string }
  | { op: 'delete'; ids: string[] }
  | { op: 'insert'; after: string; script: string }
  | { op: 'rename'; from: string; to: string }

export interface Finding {
  /** The entry it is at; nothing for what is about the whole story. */
  id?: string
  kind: string
  severity: Severity
  reason: string
  fix?: Fix
}

const LONG_SILENCE = 4 // seconds
const FEWEST_LETTERS = 4

/** The story as a script again, for the rules that read one. */
export function scriptOf(entries: readonly Entry[]): string {
  return entries
    .map((entry) => {
      if (entry.kind === 'speech') return `${entry.speaker} (${MOODS[entry.mood]}): ${entry.text.replace(/\s*\n\s*/g, ' ')}`
      if (entry.kind === 'pause') return `~ ${entry.seconds}`
      if (entry.kind === 'cue') return `* ${entry.label} | ${entry.seconds}${entry.prompt ? ` | ${entry.prompt}` : ''}`
      return `& ${entry.label}${entry.prompt ? ` | ${entry.prompt}` : ''}`
    })
    .join('\n')
}

export function findFaults(entries: readonly Entry[], performer: PerformerName, minutes?: number): Finding[] {
  const found: Finding[] = []
  const spoken = entries.filter(isSpeech)
  if (!spoken.length) return [{ kind: 'format', severity: 'error', reason: 'No spoken line was found. Every spoken line must be "Name (mood): text".' }]

  const said = new Map<string, string>()
  for (const [i, entry] of entries.entries()) {
    const add = (kind: string, severity: Severity, reason: string, fix?: Fix) => found.push({ id: entry.id, kind, severity, reason, ...(fix && { fix }) })
    const previous = entries[i - 1]
    if (entry.kind === 'pause') {
      const gone: Fix = { op: 'delete', ids: [entry.id] }
      if (i === 0 || i === entries.length - 1) add('silence_needless', 'hint', 'A pause at the very start or end is not needed.', gone)
      else if (previous?.kind === 'pause') add('silence_needless', 'warning', 'Two pauses follow each other.', gone)
      else if (entry.seconds > LONG_SILENCE) add('silence_long', 'warning', `A silence of ${entry.seconds} s is heard as a fault.`, { op: 'set', id: entry.id, seconds: 2 })
      continue
    }
    if (entry.kind === 'cue' || entry.kind === 'ambience') {
      if (entry.label && !entry.prompt) add('sound_without_description', 'hint', `«${entry.label}» has no English description, so no generator can make it; describe it or take it from the library.`)
      continue
    }
    const { id, text, mood, speaker } = entry
    const plain = plainText(text)
    const expect = text
    for (const rule of LINE_RULES) {
      if ((rule.only && rule.only !== performer) || !rule.breaks({ mood: MOODS[mood], text })) continue
      const parts = rule.kind === 'long' ? pieces(text) : []
      const fix: Fix | undefined =
        rule.kind === 'shout' ? { op: 'set', id, expect, text: calmed(text) }
        : rule.kind === 'tags' && plain ? { op: 'set', id, expect, text: plain }
        : parts[1] ? { op: 'split', id, expect, at_words: parts[1] }
        : undefined
      add(rule.kind, rule.kind === 'long' ? 'warning' : 'error', `${rule.request.replace(/^These lines/u, 'This line')}.`, fix)
    }
    const misread = performer === 'pokka' ? misreadWords(text) : []
    if (misread.length) add('pronunciation', 'warning', `Pokka misreads ${misread.map(({ word, use }) => `«${word}» (say «${use}»)`).join(', ')}. The pronunciation tool can keep the written word and change only its sound.`, { op: 'set', id, expect, text: respell(text, misread) })
    if (!entry.certain) add('speaker_unsure', 'warning', `The speaker «${speaker}» was guessed from the prose. Check it and set "speaker" (also to confirm it).`)
    const felt = speaker === NARRATOR || mood !== 'neutral' ? undefined : moodFromSpeech(plain)
    if (felt && felt !== 'neutral') add('mood', 'hint', `The words sound ${felt}, the mood is neutral. Judge it.`, { op: 'set', id, expect, mood: felt })
    if (performer === 'pokka' && letters(plain).length < FEWEST_LETTERS) add('too_short', 'hint', 'A line of a few letters often comes out unstable; join it to the line before or after, or listen to it with care.')
    if (/(?<!\p{L})(\p{L}+)\s+\1\s+\1(?!\p{L})/u.test(plain)) add('repeated_word', 'hint', 'A word stands three times in a row.')
    const key = `${speaker}|${letters(plain)}`
    if (letters(plain).length > 15 && said.has(key)) add('repeated_line', 'warning', 'The same speaker says this sentence twice.', { op: 'delete', ids: [id] })
    said.set(key, id)

    if (speaker === NARRATOR) {
      const heard = /صدا(?:ی|ها)?\s+(.{2,30})/u.exec(plain)?.[1]
      const sounding = entries.slice(Math.max(0, i - 2), i + 3).some((near) => near.kind === 'cue' || near.kind === 'ambience')
      const thing = heard ? conceptsIn(heard)[0] : undefined
      if (thing && !sounding) add('sound_missing', 'hint', `The narrator speaks of a sound (${thing.en[0]}) and none is near.`, { op: 'insert', after: id, script: `* ${thing.fa[0]} | 3 | ${thing.en[0]}, single clear sound, close, clean recording, no music, no voices` })
      if (/[؟?]\s*$/u.test(plain) && entries[i + 1]?.kind === 'speech') add('silence_missing', 'hint', 'The narrator asks a question and the next line follows at once. If it is asked of the listener, give them time.', { op: 'insert', after: id, script: '~ 2' })
    }
  }

  const spellings = Map.groupBy(charactersOf(entries), foldName)
  for (const [first, ...others] of spellings.values()) {
    for (const other of others) found.push({ kind: 'speaker_name', severity: 'error', reason: `«${other}» and «${first}» are probably one character written two ways.`, fix: { op: 'rename', from: other!, to: first! } })
  }

  // What is wrong with the whole, as a script that is checked before it is read would be.
  const wishes: PromptWishes = { ...DEFAULT_WISHES, performer, minutes, intro: 'none', outro: 'none', voices: false, music: false, sounds: 'few' }
  for (const flaw of reviewScript(scriptOf(entries), wishes)) {
    // The lines have said their own, and the sounds without description too.
    if (!flaw.kind && !/^These sounds have no|cannot pronounce|no acting tags/u.test(flaw.request)) found.push({ kind: 'story', severity: 'warning', reason: flaw.request })
  }
  if (performer === 'elevenlabs' && !spoken.some(({ text }) => /\[[^\]]+\]/u.test(text))) found.push({ kind: 'acting_tags', severity: 'hint', reason: 'No acting tag is in the story; ElevenLabs acts better with a few fitting ones (guide script_elevenlabs).' })
  const order: Severity[] = ['error', 'warning', 'hint']
  return found.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))
}

/** What rules cannot see: the reader judges it, line by line. */
export const CHECKLIST: readonly string[] = [
  ...SOUND_PLOT,
  'Each mood fits what happens at that moment, and the words sound like that mood.',
  'Each line can be said in one breath and understood by ear alone; a word that can be read in two ways has vowel marks, or a pronunciation.',
  'A silence stands where the listener needs one (a new scene, a surprise, a question to them) and nowhere else.',
  'Every sound that the story tells of is there, and no sound is there that nothing happens for.',
]
