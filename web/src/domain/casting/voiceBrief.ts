import type { Mood } from '../story/mood'
import { NARRATOR } from '../story/story'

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

const TYPES: [RegExp, string][] = [
  [/پیرزن|مادربزرگ|ننه|بی‌?بی|خاله پیر/u, 'An Iranian woman in her seventies. Clear, warm, slightly thin aged voice'],
  [/پیرمرد|پدربزرگ|بابابزرگ/u, 'An Iranian man in his seventies. Warm, slightly hoarse, unhurried aged voice'],
  [/گرگ|خرس|دیو|غول/u, "An Iranian man playing a big creature in a children's play. Deep, rough, gravelly voice, a little silly, not horror"],
  [/شیر|پادشاه|شاه/u, "An Iranian man playing a proud king in a children's play. Deep, full, self-important voice, a little funny"],
  [/پلنگ|روباه|ملکه|پری/u, "An Iranian woman playing a vain, clever character in a children's play. Smooth, elegant, playful voice"],
  [/دختر|خرگوش|موش|گنجشک|جوجه|مورچه/u, "An Iranian woman playing a small, lively character in a children's play. Light, bright, youthful adult voice"],
  [/پسر|سنجاب/u, "An Iranian woman playing a little boy in a children's play. Bright, energetic voice"],
  [/مادر|مامان|خاله|عمه|خانم/u, 'An Iranian woman in her thirties. Warm, kind, natural voice'],
  [/پدر|بابا|عمو|دایی|آقا/u, 'An Iranian man in his forties. Warm, friendly, natural voice'],
]
const ROOM =
  'Speaking natural, casual Tehrani Persian. Not breathy, not whispery. Close microphone, dry studio recording, no reverb, no music, no background noise.'

/**
 * One line of about four seconds for each mood. The clip's acting is what the story will sound like, and these were chosen by ear:
 * no trembling, breathing or shouting tags for fear, which came out seductive or angry. See docs/knowledge/voices.md.
 */
const SCRIPTS: Record<Mood, { script: string; stability: number }> = {
  neutral: { script: '[warmly] بیا بشین، برات یه چایی تازه دم ریختم. امروز هوا خیلی خوبه.', stability: 0.5 },
  happy: { script: '[happy] وای چه روز قشنگی! خیلی خوشحالم که اومدی، بیا با هم بریم تو باغچه!', stability: 0.4 },
  excited: { script: '[excited] بچه‌ها، بیاین ببینین چی پیدا کردم! باورتون نمی‌شه، بدوین بیاین!', stability: 0.35 },
  sad: { script: '[sad] دلم خیلی براش تنگ شده… کاش اون روز نمی‌رفت… خونه بدون اون خیلی ساکته…', stability: 0.45 },
  afraid: { script: '[scared] [nervous] وای… اون چی بود؟ من که کاری نکردم… بیا زودتر بریم خونه…', stability: 0.4 },
  angry: { script: '[furious] [shouting] وایسا ببینم! مگه با تو نیستم؟ گفتم تکون نخور!', stability: 0.3 },
  soft: { script: '[softly] [slowly] حالا چشم‌هاتو آروم ببند… همه جا ساکته… ماه هم داره می‌خوابه…', stability: 0.5 },
}
const NARRATION: Record<'neutral', { script: string; stability: number }> = {
  neutral: { script: '[warmly] یکی بود، یکی نبود. توی یه ده کوچیک، کنار یه جنگل بزرگ، یه خونه‌ی نقلی بود.', stability: 0.5 },
}

export function describeVoice(character: string): string {
  if (character === NARRATOR) return `An Iranian storyteller telling a bedtime story to children. Warm, clear, unhurried voice. ${ROOM}`
  const type = TYPES.find(([name]) => name.test(character))?.[1] ?? "An Iranian adult playing a friendly character in a children's play. Clear, distinctive voice"
  return `${type}. ${ROOM}`
}

export function briefFor(character: string, mood: Mood): VoiceBrief {
  const line = character === NARRATOR && mood === 'neutral' ? NARRATION.neutral : SCRIPTS[mood]
  return { description: describeVoice(character), ...line }
}

/** A line of the story with the delivery that its mood's clip has, and what the user wants besides. */
export function directed(text: string, mood: Mood, wish = ''): Direction {
  const { script, stability } = SCRIPTS[mood]
  const tags = /^(?:\[[^\]]*\]\s*)*/.exec(script)![0]
  const asked = wish.replace(/[[\]]/g, '').trim()
  return { script: `${mood === 'neutral' ? '' : tags}${asked && `[${asked}] `}${text}`, stability }
}

/** The script as a person should read it aloud: without the tags. */
export const readable = (script: string) => script.replace(/\[[^\]]*\]\s*/g, '').trim()

/** Voice designers want at least 100 characters to judge a voice by; two calm lines and a lively one show its range. */
export const auditionText = () => (['neutral', 'soft', 'happy'] as const).map((mood) => readable(SCRIPTS[mood].script)).join(' ')
