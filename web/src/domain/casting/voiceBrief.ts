import type { Mood } from '../story/mood'
import type { VoiceNote } from '../story/notes'
import { NARRATOR } from '../story/story'
import { byDescription, named, type Gender } from './gender'

/** Everything needed to make a reference clip, by a voice generator or by a person with a microphone. */
export interface VoiceBrief extends Direction {
  /** What the voice is like, for a voice designer (English works best there). */
  description: string
}

/** A text to act, and how freely. */
export interface Direction {
  /** What to say, with delivery tags for ElevenLabs v3 and v4. */
  script: string
  /** 0 (most expressive) to 1 (steadiest). */
  stability: number
}

/**
 * As ElevenLabs advises for its designer: who, then persona and emotion, then timbre and pace; only what is wanted, never what is not.
 * Always adult actors: descriptions of a child's voice are refused.
 */
interface Type {
  who: string
  persona: string
  emotion: string
  sound: string
}
const TYPES: [RegExp, Type][] = [
  [named('پیرزن|مادر\\s?بزرگ|ننه|بی‌?بی|خاله پیر'), { who: 'Female, in her seventies', persona: 'loving grandmother', emotion: 'warm, playful, caring', sound: 'Clear, slightly thin aged voice. Unhurried pace' }],
  [named('پیرمرد|پدر\\s?بزرگ|بابا\\s?بزرگ'), { who: 'Male, in his seventies', persona: 'kind grandfather', emotion: 'warm, calm, amused', sound: 'Slightly hoarse aged voice. Unhurried pace' }],
  [named('گرگ|خرس|دیو|غول'), { who: 'Male, in his fifties', persona: 'big creature in an animated film', emotion: 'greedy, grumpy, a little silly', sound: 'Very deep, rough, gravelly voice. Slow and heavy pace' }],
  [named('شیر|پادشاه|شاه'), { who: 'Male, in his fifties', persona: 'proud king in an animated film', emotion: 'self-important, grand, a little funny', sound: 'Deep, full, resonant voice. Slow, measured pace' }],
  [named('پلنگ|روباه|ملکه|پری'), { who: 'Female, in her thirties', persona: 'clever, vain character in an animated film', emotion: 'charming, sly, playful', sound: 'Smooth, elegant voice. Relaxed, teasing pace' }],
  [named('ربات|روبات'), { who: 'Male, in his twenties', persona: 'small friendly robot in an animated film', emotion: 'curious, cheerful, naive', sound: 'Light, crisp, slightly metallic voice with precise, even syllables. Steady pace' }],
  [named('دختر|خرگوش|موش|گنجشک|جوجه|مورچه'), { who: 'Female, in her twenties', persona: 'animation actress as a small lively character', emotion: 'cheerful, curious, sweet', sound: 'Light, bright, high adult voice. Lively pace' }],
  [named('پسر|سنجاب'), { who: 'Female, in her twenties', persona: 'animation actress as a cheeky lively character', emotion: 'energetic, cheeky, brave', sound: 'Bright, slightly raspy, high adult voice. Quick pace' }],
  [named('مادر|مامان|خاله|عمه|خانم'), { who: 'Female, in her thirties', persona: 'caring mother', emotion: 'warm, kind, patient', sound: 'Soft, full, natural voice. Easy pace' }],
  [named('پدر|بابا|عمو|دایی|آقا'), { who: 'Male, in his forties', persona: 'friendly father', emotion: 'warm, kind, amused', sound: 'Rounded, natural baritone voice. Easy pace' }],
]
const STORYTELLER: Type = { who: 'Female, in her thirties', persona: 'storyteller of a radio show for families', emotion: 'warm, inviting, gently playful', sound: 'Clear, full, close voice. Unhurried pace with natural pauses' }
const ANYBODY: Type = { who: 'Adult', persona: 'friendly character in an animated film', emotion: 'warm, lively', sound: 'Clear, distinctive voice. Natural pace' }

const YOUNG = /child-?like|childish|\b(?:child|girl|boy|kid|toddler|baby|infant|teen(?:age[dr]?)?)\b|\b(?:1?[1-9]|10|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven)teen)[-\s]+years?[-\s]+old|کودک|بچه|دختر\s?بچه|پسر\s?بچه/giu
/** The words for which the voice maker refuses a description. «A story for children» is fine: it is about the listeners. */
export const refusedWords = (description: string): string[] => [...new Set(description.match(YOUNG) ?? [])].filter((word) => !/^1[89]\D/u.test(word))

const NATIVE = 'Native Persian (Farsi), casual Tehrani speech.'
const RECORDING = 'Studio-quality recording, close and clean.'

/**
 * One line of about four seconds for each mood. The clip's acting is what the story will sound like, and these were chosen by ear:
 * no trembling, breathing or shouting tags for fear, which came out seductive or angry. See docs/knowledge/voices.md.
 * The tags carry the mood. Less stability would make it stronger, but the character would come out as somebody else.
 */
const SCRIPTS: Record<Mood, { script: string; stability: number }> = {
  neutral: { script: '[warmly] بیا بشین، برات یه چایی تازه دم ریختم. امروز هوا خیلی خوبه.', stability: 0.5 },
  happy: { script: '[happy] وای چه روز قشنگی! خیلی خوشحالم که اومدی، بیا با هم بریم تو باغچه!', stability: 0.5 },
  excited: { script: '[excited] بچه‌ها، بیاین ببینین چی پیدا کردم! باورتون نمی‌شه، بدوین بیاین!', stability: 0.45 },
  sad: { script: '[sad] دلم خیلی براش تنگ شده… کاش اون روز نمی‌رفت… خونه بدون اون خیلی ساکته…', stability: 0.5 },
  afraid: { script: '[scared] [nervous] وای… اون چی بود؟ من که کاری نکردم… بیا زودتر بریم خونه…', stability: 0.5 },
  angry: { script: '[furious] [shouting] وایسا ببینم! مگه با تو نیستم؟ گفتم تکون نخور!', stability: 0.4 },
  soft: { script: '[softly] [slowly] حالا چشم‌هاتو آروم ببند… همه جا ساکته… ماه هم داره می‌خوابه…', stability: 0.5 },
}
const NARRATION: Record<'neutral', { script: string; stability: number }> = {
  neutral: { script: '[warmly] یکی بود، یکی نبود. توی یه ده کوچیک، کنار یه جنگل بزرگ، یه خونه‌ی نقلی بود.', stability: 0.5 },
}

const WHO: Record<Gender, string> = { man: 'Adult male', woman: 'Adult female' }

/** The gender counts more than what the name seems to be: «شیر» may be a lioness. */
export function describeVoice(character: string, gender?: Gender): string {
  const type = character === NARRATOR ? STORYTELLER : TYPES.find(([name]) => name.test(character))?.[1]
  const fits = type && (!gender || byDescription(type.who) === gender)
  const { who, persona, emotion, sound } = fits ? type : { ...(character === NARRATOR ? STORYTELLER : ANYBODY), ...(gender && { who: WHO[gender] }) }
  return `${NATIVE} ${who}. ${RECORDING} Persona: ${persona}. Emotion: ${emotion}. ${sound}.`
}

/** The script's own notes come before the program's guesses. */
export function briefFor(character: string, mood: Mood, note?: VoiceNote, gender?: Gender): VoiceBrief {
  const line = note?.lines[mood] ? directed(note.lines[mood], mood) : character === NARRATOR && mood === 'neutral' ? NARRATION.neutral : SCRIPTS[mood]
  const described = note?.description && (!gender || (byDescription(note.description) ?? gender) === gender) ? note.description : ''
  return { description: described ? `${NATIVE} ${described.replace(/[.\s]+$/u, '')}. ${RECORDING}` : describeVoice(character, gender), ...line }
}

/** A line of the story with the delivery that its mood's clip has, unless it starts with a tag of its own, and what the user wants besides. */
export function directed(text: string, mood: Mood, wish = ''): Direction {
  const { script, stability } = SCRIPTS[mood]
  const tags = /^(?:\[[^\]]*\]\s*)*/.exec(script)![0]
  const asked = wish.replace(/[[\]]/g, '').trim()
  return { script: `${mood === 'neutral' || text.startsWith('[') ? '' : tags}${asked && `[${asked}] `}${text}`, stability }
}

/** The script as a person should read it aloud: without the tags. */
export const readable = (script: string) => script.replace(/\[[^\]]*\]\s*/g, '').trim()

/** Calm lines that a voice reads when more of it must be heard than its clip has: about half a minute. */
export const READING: readonly string[] = [
  readable(NARRATION.neutral.script),
  readable(SCRIPTS.neutral.script),
  'صبح که شد، آفتاب از پنجره تابید تو. پرنده‌ها روی درخت حیاط آواز می‌خوندن.',
  'مادر نون تازه خریده بود. همه دور سفره نشستن و با هم صبحونه خوردن.',
  'بعد راه افتادن سمت باغ. کنار رودخونه پر از گل‌های زرد و سفید بود.',
  'شب، وقتی همه خواب بودن، ماه آروم آروم از پشت کوه بالا اومد.',
]
