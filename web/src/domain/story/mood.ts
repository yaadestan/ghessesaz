/** The tones a line can have. The speech model has no emotion control: a mood picks the reference clip and the punctuation. */
export const MOODS = {
  neutral: 'معمولی',
  happy: 'خوشحال',
  excited: 'هیجان‌زده',
  sad: 'غمگین',
  afraid: 'ترسیده',
  angry: 'عصبانی',
  soft: 'آرام و زمزمه',
} as const

export type Mood = keyof typeof MOODS
export const MOOD_IDS = Object.keys(MOODS) as Mood[]

/** Word beginnings that reveal a mood, in Persian stage directions and in the English tags of older scripts. */
const SIGNS: [Mood, RegExp][] = [
  ['afraid', /ترس|وحشت|هراس|لرز|نگران|مضطرب|دلهره|دستپاچه|هول|\b(?:afraid|scared|frighten|terrif|panic|worried|nervous|trembl|startled)/iu],
  ['angry', /عصبان|خشم|غضب|فریاد|داد (?:زد|کشید)|غر(?:ید|ش)|با تندی|کلافه|طلبکار|\b(?:angry|furious|growl|menac|shout|scold)/iu],
  ['sad', /غمگین|ناراحت|گریه|بغض|غصه|با آه|دلتنگ|دلشکسته|ناامید|پشیمان|پشیمون|شرمنده|التماس|\b(?:sad|cry|sob|sigh|longing|bored)/iu],
  ['excited', /هیجان|ذوق|جیغ|با شوق|تعجب|شگفت|حیرت|مغرور|با غرور|پیروز|\b(?:excit|amazed|proud|full of wonder|announcing)/iu],
  ['happy', /خوشحال|شاد|خند|لبخند|مهربان|مهربون|شیطنت|شیطون|بازیگوش|شوخ|امیدوار|\b(?:happ|cheer|laugh|chuckl|amused|playful|warm|smil|delight)/iu],
  ['soft', /آرام|آروم|آهسته|زمزمه|یواش|زیر لب|پچ.?پچ|خجالت|خواب.?آلود|خسته|\b(?:soft|whisper|gentle|cozy|hushed|slowly|calm|tender)/iu],
]

const moodIn = (text: string): Mood | undefined => SIGNS.find(([, sign]) => sign.test(text))?.[0]

/** The mood a stage direction names: «ترسیده», «با خنده», "[growling, menacing]". An exact label always wins. */
export function moodFromDirection(direction: string): Mood | undefined {
  const label = direction.trim()
  return MOOD_IDS.find((id) => id === label || MOODS[id] === label) ?? moodIn(label)
}

/** A guess from the words themselves, for a line without any direction. */
export function moodFromSpeech(text: string): Mood | undefined {
  if (/(?<!\p{L})(?:کمک(?=\s*[!…])|وای خدا|ای وای|یا خدا)(?!\p{L})/u.test(text)) return 'afraid'
  if (/می‌?خورمت|خفه شو|ساکت شو|گم شو|وایسا ببینم/u.test(text)) return 'angry'
  if (/(?<!\p{L})(?:هورا|آخ ?جون|به به)(?!\p{L})/u.test(text)) return 'excited'
  return undefined
}
