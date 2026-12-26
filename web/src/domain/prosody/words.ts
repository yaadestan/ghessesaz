import type { Mood } from '../story/mood'

/** What Persian words tell about how a sentence is said. A few lists instead of a parser: they are easy to correct, and a miss only leaves the reading of the model as it is. */

const only = (words: string) => new RegExp(`^(?:${words})$`, 'u')

/** Listeners wait for what comes after these, so the teller stops before them. */
export const isTurn = (word: string) => only('ناگهان|یهو|یهویی|یکهو|یک‌دفعه|یه‌دفعه|یکدفعه|یه‌هو').test(word)
/** Calls that are nearly sung. */
export const isCall = (word: string) => only('وای|آخ|آه|اوه|واو|هورا|آهان|اوف').test(word)
/** Words that say how much; a happy or an excited voice leans on them. */
export const isMeasure = (word: string) => only('خیلی|چقدر|چه‌قدر|همه‌ی|همه|اصلا|اصلاً|هیچ').test(word)
export const isNumber = (word: string) => only('یک|یه|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|یازده|دوازده|سیزده|چهارده|پانزده|پونزده|شانزده|شونزده|هفده|هیفده|هجده|هیجده|نوزده|بیست').test(word)
/** «گفت», «پرسید», «داد زد» at the end of a line: what is said follows at once. */
export const announces = (text: string) => /(?<!\p{L})(?:گفت|پرسید|فریاد زد|داد زد|جواب داد|صدا زد|زمزمه کرد)(?:م|ی|ن|ند|یم)?[\s:،]*$/u.test(text)

const STEMS = 'کرد|شد|بود|گفت|رفت|زد|داد|گرفت|کشید|آورد|گذاشت|رسید|نشست|برداشت|داشت|اومد|آمد|افتاد|پرید|دوید|دید|خورد|بست|موند|ماند|خندید|شنید|ترسید|خوابید|ایستاد|کنید|کن|شو|شمرد|چرخید|برگشت|باش|هست|نیست|مونده|شده|کرده|بوده|رفته'
const VERB = new RegExp(`^(?:ن?می[‌ ]?\\p{L}+|(?:در|بر|ن|ب)?(?:${STEMS})(?:م|ی|ه|یم|ید|ین|ن|ند)?|ب\\p{L}{2,}(?:ین|یم|ید|ن|م|ه))$`, 'u')
export const isVerb = (word: string) => VERB.test(word)

/** A new thought starts with these wherever they are, */
export const opens = (word: string) => only('ولی|اما|چون|وقتی|اگه|اگر|پس|بعدش|انگار|درحالی‌که').test(word)
/** and with these only after a verb. */
export const opensAfterVerb = (word: string) => only('تا|بعد').test(word)

/** How much longer or shorter the rests are in a mood. */
export const REST_OF: Record<Mood, number> = { neutral: 1, happy: 0.9, excited: 0.8, angry: 0.8, afraid: 1.1, sad: 1.25, soft: 1.25 }
