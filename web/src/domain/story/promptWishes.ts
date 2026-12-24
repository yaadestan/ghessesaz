import type { PerformerName } from './delivery'

/** What the user wants of the script. Every choice changes the prompt, and `reviewScript` checks the answer against the same choices. */
export interface PromptWishes {
  /** A whole story to adapt, or only an idea for one. */
  task: 'adapt' | 'write'
  /** For a story that is adapted. */
  fidelity: 'close' | 'free'
  /** For a story that the assistant invents. */
  ending: 'happy' | 'surprise' | 'open' | 'bitter'
  /** Who will speak the script; only ElevenLabs gets acting tags. */
  performer: PerformerName
  /** About how long the play should be; nothing for as long as the story needs. */
  minutes?: number
  age: Age
  tone: Tone
  /** The tone in the user's own words. */
  toneWish: string
  /** Everyday speech, the written language, or a narrator who speaks like a book and characters who do not. */
  language: 'spoken' | 'mixed' | 'written'
  /** Whether somebody tells the story between the characters' lines. */
  narration: 'free' | 'always' | 'never'
  /** The most characters besides the narrator; nothing to leave it to the assistant. */
  cast?: number
  /** The name of the programme that the story is part of. */
  show: string
  intro: Intro
  introWish: string
  outro: Outro
  outroWish: string
  /** Pauses in which the narrator asks the listener something. */
  asks: 'none' | 'few' | 'many'
  sounds: 'none' | 'few' | 'rich'
  /** Whether it describes music for the start, under the story and for the end. */
  music: boolean
  /** Whether it describes the voice of each character, with what to say in a sample of each mood. */
  voices: boolean
  /** What the listener should take from it, what must be in it, and what must not. */
  message: string
  include: string
  avoid: string
}

export type Age = 'small' | 'young' | 'older' | 'teen' | 'youth' | 'adult' | 'family'
export type Tone = 'playful' | 'bedtime' | 'adventure' | 'comic' | 'mystery' | 'scary' | 'tender' | 'epic' | 'custom'
/** How the programme starts before the story, and how it ends after it. */
export type Intro = 'none' | 'hook' | 'classic' | 'radio' | 'chat' | 'riddle' | 'scene' | 'custom'
export type Outro = 'none' | 'recap' | 'short' | 'questions' | 'activity' | 'sleep' | 'next' | 'credits' | 'custom'

export const DEFAULT_WISHES: PromptWishes = {
  task: 'adapt', fidelity: 'close', ending: 'happy', performer: 'pokka',
  age: 'young', tone: 'playful', toneWish: '', language: 'spoken', narration: 'free',
  show: '', intro: 'hook', introWish: '', outro: 'recap', outroWish: '', asks: 'none', sounds: 'few', music: true, voices: true,
  message: '', include: '', avoid: '',
}

/** Whole programmes to start from; the user changes what they like. The task, the performer and the user's own words stay. */
export const PRESETS: readonly { name: string; wishes: Partial<PromptWishes> }[] = [
  { name: 'قصهٔ کودک', wishes: { age: 'young', tone: 'playful', minutes: 5, intro: 'hook', outro: 'recap', asks: 'few', sounds: 'few', narration: 'always', language: 'spoken' } },
  { name: 'قصهٔ شب', wishes: { age: 'small', tone: 'bedtime', minutes: 8, intro: 'classic', outro: 'sleep', asks: 'none', sounds: 'few', narration: 'always', language: 'spoken' } },
  { name: 'نمایش رادیویی', wishes: { age: 'family', tone: 'adventure', minutes: 15, intro: 'radio', outro: 'credits', asks: 'none', sounds: 'rich', narration: 'free', language: 'spoken' } },
  { name: 'معمایی نوجوان', wishes: { age: 'teen', tone: 'mystery', minutes: 15, intro: 'scene', outro: 'next', asks: 'none', sounds: 'rich', narration: 'free', language: 'spoken' } },
  { name: 'پادکست بزرگسال', wishes: { age: 'adult', tone: 'tender', minutes: 20, intro: 'scene', outro: 'short', asks: 'none', sounds: 'few', narration: 'always', language: 'mixed' } },
]

const wanted = (frame: Intro | Outro, wish: string) => frame !== 'none' && (frame !== 'custom' || Boolean(wish.trim()))
export const wantsIntro = ({ intro, introWish }: PromptWishes) => wanted(intro, introWish)
export const wantsOutro = ({ outro, outroWish }: PromptWishes) => wanted(outro, outroWish)

/** Measured on finished plays, pauses included. */
export const WORDS_A_MINUTE = 130
/** Assistants shorten what does not fit into one answer, so a long script is written in parts of about this many minutes. */
const PART = 8
export const LONGEST = 180

export const partsOf = ({ minutes }: PromptWishes) => (minutes && minutes > PART * 1.5 ? Math.ceil(minutes / PART) : 1)
/** What to say to the assistant for the next part. */
export const NEXT_PART = 'ادامه'
