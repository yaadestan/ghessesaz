import { hertz } from '../audio/acoustics'
import type { Samples } from '../audio/signal'
import { NARRATOR } from '../story/story'
import { MORE_MEN, MORE_WOMEN } from './firstNames'
import { pitchOf } from './voiceSample'

/** Whether a man or a woman plays a character. Small children and animals may have either: grown actors play them. */
export type Gender = 'man' | 'woman'
export const GENDERS: Record<Gender, string> = { man: 'مرد', woman: 'زن' }

/** Finds whole words only: «شیر» is not in «شیرین». A small ending may follow: «گرگه», «موشی», «خرسک». */
export const named = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})[هیکو]?(?!\\p{L})`, 'u')

/** Who a character is to others. The first of them tells: «مادر علی» is a woman, «پدر مریم» a man. */
const WOMAN = 'زن|پیرزن|زن‌?عمو|زن‌?دایی|خانم|خانوم|بانو|خاتون|بیگم|مادر|مامان|ننه|بی‌?بی|مادر\\s?بزرگ|مامان\\s?بزرگ|عزیز\\s?جون|خاله|عمه|عروس|ملکه|شهبانو|شاهدخت|حاج(?:ی|یه)?\\s?خانو?م|دختر\\s?(?:خاله|عمو|عمه|دایی)|خواهر|پرستار'
const MAN =
  'مرد|پیرمرد|آقای?|پدر|بابای?|پدر\\s?بزرگ|بابا\\s?بزرگ|آقا\\s?(?:جون|بزرگ)|عمو|دایی|شوهر|داماد|برادر|داداش|خان|حاجی?|حاج\\s?آقا|مش|مشدی|مشتی|کربلایی|کل|اوس|اوستا|شاه|پادشاه|سلطان|وزیر|کدخدا|پهلوان|ملا|شیخ|درویش|چوپان|هیزم\\s?شکن|شکارچی|آهنگر|نجار|سرباز|پسر\\s?(?:خاله|عمو|عمه|دایی)'
const KIN = new RegExp(`(?<!\\p{L})(?:(?<woman>${WOMAN})|(?<man>${MAN}))(?!\\p{L})`, 'u')

/** Common first names. Names that both have (نور، رضوان، عصمت، جهان…) are left out. */
const WOMEN = new Set(
  `مریم امینه سعیده وحیده مجیده رشیده حبیبه نادره صادقه نعیمه جلیله فاطمه زهرا زینب سارا سارینا ساره سمیه سمیرا سمانه سحر سپیده ستاره سوسن سیما سیمین سودابه سوگند سوگل سهیلا سلما سمین شیرین شیوا شیما شهلا شهناز شهین شهره شهرزاد شبنم شکوفه شکوه شقایق شادی شراره شهربانو صبا صدف صغری صدیقه صفورا طاهره طیبه طوبی عاطفه عذرا عارفه عسل غزل غزاله فرشته فرزانه فریبا فریده فرح فرحناز فرناز فروغ فهیمه فائزه فخری قمر کبری کلثوم کتایون کیمیا گلی گلنار گلناز گلرخ گیتی گلاره گلاب لیلا لیلی لاله لیدا ماه‌منیر مرضیه معصومه منصوره منیژه منیره مینا مینو مهناز مهتاب مهری مهین مهسا مهدیه محبوبه محدثه ملیحه مژگان مژده ملینا مرجان مرجانه مائده مهشید مهوش نازنین نازی ناهید نرگس نسرین نسترن نسیم نگار نگین نیلوفر نیره نوشین نیکی ندا نفیسه نجمه نرجس وجیهه ویدا هانیه هاجر هدی هدیه هستی هما هلیا یاسمن یاسمین یلدا یگانه آتنا آذر آرزو آزاده آزیتا آسیه آمنه آوا آیدا آیلین آناهیتا اعظم اکرم الهام الهه الناز المیرا اقدس اختر اشرف افسانه افسون باران بهار بهاره بهناز بنفشه پروانه پروین پری پریسا پریناز پرستو پگاه پونه تارا ترانه تهمینه ترنم ثریا ثمین جمیله حدیث حدیثه حانیه حلیمه حمیده حمیرا حوا خدیجه خورشید دلارام دنیا رعنا رقیه رویا رؤیا ریحانه راحله راضیه ربابه رخساره روشنک رودابه زری زرین زلیخا زیبا ژاله ژیلا کوکب بتول بدری سکینه سلطنت نرگس‌خاتون آنا نازگل گلبهار ماهک`.split(/\s+/u),
)
const MEN = new Set(
  `قنبر علی حسن حسنی حسین محمد احمد محمود رضا مهدی هادی مجتبی مصطفی مرتضی ابراهیم اسماعیل اسحاق یعقوب یوسف یونس موسی عیسی داوود داود سلیمان ایوب نوح اکبر اصغر جعفر صادق باقر کاظم جواد تقی نقی عباس قاسم حمزه حیدر صفدر غضنفر رمضان شعبان رجب مراد غلام غلامرضا غلامحسین عبدالله عبداله عبدل کریم رحیم رحمان رحمت نعمت قدرت حشمت عزت‌الله حجت فتح‌الله اسدالله اسد یدالله نصرالله نصرت حبیب حمید مجید سعید وحید فرید رشید رسول نبی نادر ناصر منصور مسعود محسن میثم مالک ماشالله امیر امین امید ایرج ایمان احسان ارسلان اردشیر اردلان اشکان افشین آرش آرمان آرمین آریا آرین آرشام بابک باربد بردیا برزو بهرام بهروز بهزاد بهمن بهنام بیژن بنیامین پارسا پرویز پیمان پویا پوریا پدرام پژمان پیروز تیمور تورج جمشید جلال جمال جهانگیر جهانشاه حامد حافظ خسرو خلیل خداداد داریوش دانیال رستم رامین روزبه روح‌الله رهام زال ذبیح سام سامان سینا سیاوش سیامک سهراب سهیل سروش سپهر سیروس سعدی ستار سالار شاهین شاهرخ شاپور شهرام شهریار شهاب شایان شروین صابر صالح صمد طاهر طاها عادل عارف عرفان علیرضا عماد غفور فرامرز فرهاد فرزاد فرشاد فرشید فریدون فربد فردین فواد کاوه کامران کامبیز کامیار کیان کیوان کوروش کورش کیومرث کیارش گودرز گیو لقمان لطیف مازیار ماهان مانی منوچهر مهران مهرداد مهیار میلاد نیما نوید نریمان هومن هوشنگ هاشم هرمز همایون یاشار یحیی یاسر پینوکیو`.split(/\s+/u),
)
const FIRST_NAMES = new Map<string, Gender>([...MORE_WOMEN.split(' ').map((name) => [name, 'woman'] as const), ...MORE_MEN.split(' ').map((name) => [name, 'man'] as const)])
/** «حسنک» and «علیکو»: a small ending changes nothing. A ه does: «سعیده» is not «سعید». */
const plainName = (word: string) => [word, word.replace(/ک?و?$/u, '')]

/** The name alone: by what the character is to others, and by its first name. */
function byName(name: string): Gender | undefined {
  const kin = KIN.exec(name)?.groups
  if (kin) return kin.woman ? 'woman' : 'man'
  for (const word of [name, ...name.split(/[\s\u200c]+/u)])
    for (const form of plainName(word)) {
      if (WOMEN.has(form)) return 'woman'
      if (MEN.has(form)) return 'man'
    }
  // The long list has rare names that are also common words, so only the first word is looked up: «زیور همسایه».
  return FIRST_NAMES.get(name.split(/[\s\u200c]+/u)[0]!)
}

/** What an English or Persian description of a voice says first: «Female, plays a boy» is a woman. */
export function byDescription(description: string): Gender | undefined {
  const said = /\b(?:(?<woman>female|woman|lady|actress|grandmother|mother)|(?<man>male|man|gentleman|actor|grandfather|father))\b/iu.exec(description)?.groups ?? KIN.exec(description)?.groups
  return said && (said.woman ? 'woman' : 'man')
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** How others call the character in the story: «مش صفر», «قمر خانم». */
function byAddress(name: string, story: string): Gender | undefined {
  const called = new RegExp(`(?<!\\p{L})(?:(?<title>آقا|آقای|مش|مشدی|مشتی|کربلایی|عمو|دایی|بابا|خان\\s?داداش)\\s|(?<lady>خانم|خانوم|ننه|خاله|عمه|بی‌?بی)\\s)?${escaped(name)}(?:[\\s\\u200c](?:(?<lord>خان|آقا)|(?<madam>خانم|خانوم|خاتون|بانو)))?(?!\\p{L})`, 'gu')
  for (const { groups } of story.matchAll(called)) {
    if (groups?.madam || groups?.lady) return 'woman'
    if (groups?.title || groups?.lord) return 'man'
  }
}

/** Whether a man or a woman speaks, as far as the script, the name or the story tells. Nothing for animals, children and unknown names. */
export function guessGender(name: string, description = '', story = ''): Gender | undefined {
  if (name === NARRATOR) return byDescription(description)
  return byDescription(description) ?? byName(name) ?? byAddress(name, story)
}

/** Voices between the two may be either. The calm clips of men measured 100 to 137 Hz, of women from 168 Hz up. */
const MAN_BELOW = 150
const WOMAN_ABOVE = 162 // Hz
/** What a clip sounds like, by its pitch. `raised` is what the effects add, in semitones. */
export function genderHeard(clip: Samples, raised = 0): Gender | undefined {
  const pitch = pitchOf(clip)
  if (pitch === undefined) return undefined
  const heard = hertz(pitch + raised)
  return heard < MAN_BELOW ? 'man' : heard > WOMAN_ABOVE ? 'woman' : undefined
}
