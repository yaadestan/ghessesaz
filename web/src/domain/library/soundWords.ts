import { normalizeCharacters } from '../text/persian'

/** One thing that can be heard, with the words people look for it by; the first of each language is its name. */
export interface Concept {
  fa: readonly string[]
  en: readonly string[]
}

const WORDS: readonly (readonly [fa: string, en: string])[] = [
  ['باران|بارون|بارندگی|نم نم', 'rain|rainfall|drizzle'], ['رعد و برق|رعد|صاعقه|آذرخش|توفان|طوفان', 'thunder|thunderstorm|storm|lightning'],
  ['باد|نسیم|وزش', 'wind|breeze|gust'], ['آب|چکه|قطره|شرشر', 'water|drip|splash'], ['رودخانه|رودخونه|رود|نهر|جوی|جویبار', 'river|stream|brook|creek'],
  ['دریا|ساحل|موج|اقیانوس', 'sea|ocean|beach|waves|wave'], ['جنگل|بیشه', 'forest|woods|jungle'], ['آتش|آتیش|شعله|هیزم|بخاری', 'fire|campfire|fireplace|flame|crackling'],
  ['برف|یخ', 'snow|ice'], ['شب|جیرجیرک|سیرسیرک', 'night|crickets|cricket'], ['صبح|سحر|طلوع', 'morning|dawn'], ['ده|روستا|مزرعه|دهات', 'farm|village|countryside|rural'],
  ['پرنده|پرندگان|گنجشک|بلبل|چهچه|جیک جیک', 'bird|birds|birdsong|sparrow|nightingale|chirping'], ['کلاغ|قارقار|زاغ', 'crow|raven|caw'], ['خروس|قوقولی', 'rooster|cockerel|cock crow'], ['مرغ|جوجه', 'chicken|hen|chicks'],
  ['اردک|غاز', 'duck|goose|quack'], ['جغد', 'owl|hoot'], ['گرگ|زوزه', 'wolf|howl|howling|wolves'], ['سگ|پارس|واق واق', 'dog|bark|barking'], ['گربه|میو', 'cat|meow|purr'],
  ['شیر|غرش', 'lion|roar'], ['خرس', 'bear|growl'], ['بز|بزغاله', 'goat|bleat'], ['گوسفند|بره|گله|بع بع', 'sheep|lamb|flock'], ['گاو|ماما', 'cow|cattle|moo'], ['اسب|شیهه|سم اسب', 'horse|neigh|gallop|hooves'], ['الاغ|خر', 'donkey|bray'],
  ['موش', 'mouse|squeak'], ['قورباغه', 'frog|croak'], ['زنبور|مگس|پشه|وزوز', 'bee|fly|insect|buzz|buzzing'], ['مار', 'snake|hiss'], ['فیل', 'elephant'], ['میمون', 'monkey'],
  ['در زدن|تق تق|کوبیدن در', 'knock|knocking'], ['در|دروازه|جیر جیر در|بستن در|باز شدن در', 'door|gate|creak|creaking'], ['زنگ|ناقوس|زنگوله', 'bell|bells|chime|ring'], ['قدم|پا|راه رفتن|دویدن', 'footsteps|footstep|walking|running|steps'],
  ['ساعت|تیک تاک', 'clock|ticking|tick'], ['شیشه|شکستن', 'glass|break|breaking|shatter|smash'], ['افتادن|سقوط|تالاپ', 'fall|falling|thud|drop'], ['ضربه|مشت|کوبیدن', 'hit|punch|impact|bang'], ['قل خوردن|قل قل|غلتیدن', 'roll|rolling'],
  ['بشقاب|ظرف|قاشق|آشپزخانه', 'dishes|cutlery|kitchen|spoon'], ['غذا|خوردن|جویدن|ملچ مولوچ', 'eat|eating|chew|chewing|crunch'], ['نوشیدن|قلپ', 'drink|drinking|gulp|slurp'], ['کاغذ|کتاب|ورق', 'paper|book'],
  ['ماشین|اتومبیل|موتور', 'car|engine|motor|traffic'], ['قطار', 'train|locomotive'], ['هواپیما', 'airplane|plane|aircraft'], ['کشتی|قایق', 'boat|ship'], ['خیابان|خیابون|شهر|ترافیک', 'street|city|urban'], ['بازار|شلوغی|جمعیت|همهمه', 'market|crowd|people|bazaar|chatter'],
  ['بچه|کودک|بچه ها|زمین بازی', 'child|children|kids|playground'], ['خنده|قهقهه', 'laugh|laughter|laughing|giggle'], ['گریه|هق هق', 'cry|crying|sob'], ['جیغ|فریاد|داد', 'scream|shout|yell'], ['آه|نفس|خرناس|خر و پف', 'sigh|breath|breathing|snore|snoring'], ['عطسه|سرفه', 'sneeze|cough'], ['دست زدن|تشویق', 'applause|clapping|clap'], ['سوت', 'whistle|whistling'],
  ['جادو|جادویی|پری|سحرآمیز', 'magic|magical|sparkle|fairy'], ['پول|سکه', 'coin|coins|money'], ['شمشیر|جنگ', 'sword|battle'], ['انفجار|بمب', 'explosion|explode|boom'], ['پرش|بوینگ|فنر', 'jump|boing|spring'], ['ووش|حرکت سریع', 'whoosh|swoosh|swish'], ['پاپ|ترکیدن', 'pop|burst'],
  ['موسیقی|آهنگ|ترانه|ملودی', 'music|song|melody|tune'], ['لالایی', 'lullaby'], ['پیانو', 'piano'], ['گیتار', 'guitar'], ['فلوت|نی', 'flute'], ['ویولن|کمانچه', 'violin|fiddle'], ['سنتور|سه تار|تار|ایرانی', 'santur|setar|tar|persian|iranian'], ['طبل|دف|تنبک', 'drum|drums|percussion|daf|tombak'], ['جعبه موسیقی', 'music box'],
  ['شاد|خوشحال', 'happy|cheerful|joyful|playful'], ['غمگین|غم', 'sad|melancholy'], ['آرام|ملایم', 'calm|peaceful|gentle|soft|relaxing'], ['ترسناک|ترس|دلهره', 'scary|spooky|horror|creepy|suspense'], ['هیجان|هیجان زده|ماجراجویی', 'excited|adventure|exciting|epic'],
  ['زن|خانم', 'woman|female'], ['مرد|آقا', 'man|male'], ['پیرزن|مادربزرگ', 'old woman|grandmother'], ['پیرمرد|پدربزرگ', 'old man|grandfather'], ['راوی|قصه گو', 'narrator|storyteller'],
]
export const CONCEPTS: readonly Concept[] = WORDS.map(([fa, en]) => ({ fa: fa.split('|'), en: en.split('|') }))
const MUSICAL = new Set(['موسیقی', 'لالایی', 'پیانو', 'گیتار', 'فلوت', 'ویولن', 'سنتور', 'طبل', 'جعبه موسیقی'])

const EMPTY = new Set(['صدا', 'صدای', 'صداهای', 'یک', 'یه', 'و', 'با', 'از', 'در', 'روی', 'توی', 'برای', 'sound', 'sounds', 'of', 'the', 'a', 'an', 'in', 'on', 'and', 'effect', 'wav', 'mp3', 'ogg'])

/** Words as they are compared: one spelling of each letter, small letters, no signs. */
export const wordsOf = (text: string) =>
  normalizeCharacters(text)
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0654\u0670]/gu, '')
    .replace(/أ|إ/gu, 'ا')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
/** The words that say something; "در" alone is a door. */
export function tellingWords(text: string): string[] {
  const all = wordsOf(text)
  const telling = all.filter((word) => !EMPTY.has(word))
  return telling.length ? telling : all
}

const ENDINGS = { fa: ' ?(?:ها|های|هایی|ی|ه)?', en: '(?:s|es)?' }
const patterns = CONCEPTS.map(({ fa, en }) => new RegExp(` (?:(?:${fa.map((word) => wordsOf(word).join(' ')).join('|')})${ENDINGS.fa}|(?:${en.join('|')})${ENDINGS.en}) `, 'u'))
/** The things that a text is about, in either language. */
export function conceptsIn(text: string): Concept[] {
  const plain = ` ${tellingWords(text).join(' ')} `
  const whole = ` ${wordsOf(text).join(' ')} `
  // "در زدن" is lost without its "در", and a lone "در" in a sentence is only a preposition.
  return CONCEPTS.filter((concept, i) => patterns[i]!.test(plain) || (concept.fa[0]!.includes(' ') && patterns[i]!.test(whole)))
}

export const isMusic = (text: string) => conceptsIn(text).some(({ fa }) => MUSICAL.has(fa[0]!))

/** What to ask a library in English for: the English name of each thing, and what was already English. */
export function inEnglish(query: string): string {
  const english = wordsOf(query).filter((word) => /^[a-z\d]+$/u.test(word) && !EMPTY.has(word))
  return english.length ? english.join(' ') : conceptsIn(query).map(({ en }) => en[0]!).join(' ')
}
