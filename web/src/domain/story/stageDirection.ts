import { moodFromDirection, type Mood } from './mood'
import type { Cue, Pause } from './story'

const ALONE = /^(?:\[([^[\]]+)\]|[(（]([^()（）]+)[)）])$/u
const PAUSE = /^(?:مکث|سکوت|pause|silence)(?!\p{L})\s*:?\s*(?<how>کوتاه|بلند|طولانی|short|long)?\s*(?:(?<number>\d+(?:\.\d+)?)|(?<word>نیم|یک|یه|دو|سه|چهار|پنج))?\s*(?:ثانیه(?:\s?ای)?|s|sec(?:ond)?s?)?$/iu
/** «صدا: رعد» is called «رعد», and «صدای در» stays «صدای در». */
const SOUND = /^(?:(?:افکت|صدا|جلوه صوتی|sound(?: effect)?|sfx)\s*:\s*(?<named>.+)|(?<whole>(?:صدای|موسیقی|آهنگ|music)(?!\p{L}).*))$/iu
/** «صدای لرزان» and «با اخم» are how somebody speaks, and nothing to be heard by itself; «صدای آرام باران» is. */
const ACTING = /^(?:با (?:صدا|لحن|اخم|طعنه|تمسخر|کنایه|عجله|تردید|اطمینان|احترام|ادب|حسرت|افسوس|خود)(?:ی|ش)?(?:\s+[\p{L}\p{M}\u200c]+){0,3}|زیر لب|رو به(?:\s+[\p{L}\p{M}\u200c]+){1,3}|صدای(?:\s+(?:و\s+)?(?:خیلی\s+)?(?:آرام|آروم|آهسته|یواش|بلند|لرزان|گرفته|خفه|بم|کلفت|نازک|زیر|خسته|ضعیف|خشن|گرم|مهربان|محکم|جدی|شاد|غمگین|عصبانی|ترسیده|ترسان|هیجان‌زده|بغض‌آلود|گریان|خندان|کودکانه|مرموز|مردانه|زنانه))+)$/u
/** «خندان», «خیلی عصبانی», «با خنده», «در حال گریه»: a whole word for how somebody is, so that «آرامگاه حافظ» and «شهر شادی» stay in the story. */
const MANNER = /^(?:(?:خیلی|کمی|یه کم|یک کم|کاملا|کاملاً|بسیار)\s+)?(?:(?:با|از|در حال|پر از)\s+(?:[\p{L}\p{M}\u200c]+\s*){1,3}|(?:نا)?(?:آرام|آروم|آهسته|یواش|شاد|خوشحال|خندان|خنده|لبخند|مهربان|مهربون|عصبانی|خشمگین|عصبی|غمگین|ناراحت|گریان|گریه|بغض|دلتنگ|ناامید|پشیمان|پشیمون|شرمنده|ترسیده|ترسان|وحشت‌زده|هراسان|لرزان|نگران|مضطرب|دستپاچه|هیجان‌زده|ذوق‌زده|متعجب|شگفت‌زده|حیرت‌زده|مغرور|پیروزمندانه|شیطنت|شوخ|بازیگوش|امیدوار|کلافه|طلبکار|زمزمه|پچ‌پچ|پچ پچ|جیغ|فریاد|خسته|خواب‌آلود|خجالت‌زده|خجالتی|التماس)(?:‌?(?:کنان|وار|تر|انه))?(?:\s+و\s+[\p{L}\p{M}\u200c]+)?|[\x20-\x7e]+)$/u
const SECONDS: Record<string, number> = { کوتاه: 0.5, short: 0.5, بلند: 2, طولانی: 2, long: 2, نیم: 0.5, یک: 1, یه: 1, دو: 2, سه: 3, چهار: 4, پنج: 5 }
const CUE_SECONDS = 4

const insideOf = (line: string) => {
  const alone = ALONE.exec(line)
  return (alone?.[1] ?? alone?.[2])?.trim()
}

/** A line that only tells an actor how to speak; nobody reads it aloud. */
export function isForActors(line: string): boolean {
  const said = insideOf(line) ?? ''
  return tellsHow(said) || /^(?:با [\p{L}\p{M}\u200c]+|(?:ن?می)\u200c?[\p{L}\p{M}]+د)$/u.test(said)
}

/** «با خنده», «خیلی آرام»; more words than that say something of the story. */
function tellsHow(words: string): boolean {
  const many = words.split(' ').length
  return ACTING.test(words) || (many <= (/^(?:با|از|در حال) /u.test(words) ? 4 : 3) && MANNER.test(words) && moodFromDirection(words) !== undefined)
}

/** The words of a line without what stands in brackets for the actor; the mood is the one of brackets at its start. */
export function withoutAsides(line: string): { text: string; mood?: Mood } {
  let mood: Mood | undefined
  const text = line.replace(/\s*[(（]([^()（）]{1,40})[)）]/gu, (all: string, said: string, at: number) => {
    const words = said.trim()
    // «من (از ترس گرگ) فرار کردم»: in the middle of a line, more words than «با خنده» belong to the story.
    if (at > 0 && /^(?:(?:پر )?از |با(?: \S+){2})/u.test(words) && !ACTING.test(words)) return all
    if (at === 0 && tellsHow(words)) mood = moodFromDirection(words)
    if (tellsHow(words)) return ''
    const stage = stageDirection(`(${words})`)
    return stage?.kind === 'pause' ? ` [pause:${stage.seconds}] ` : all
  })
  return { text: text.replace(/\s+/gu, ' ').trim(), ...(mood && { mood }) }
}

/** A line that is only a direction in brackets, as plays have them: a pause or a sound. Other directions are for actors who are seen. */
export function stageDirection(line: string): Omit<Pause, 'id'> | Omit<Cue, 'id'> | undefined {
  const said = insideOf(line)
  if (!said) return undefined
  const pause = PAUSE.exec(said)?.groups
  if (pause) return { kind: 'pause', seconds: Number(pause.number ?? SECONDS[pause.word ?? pause.how ?? ''] ?? 1) }
  const sound = SOUND.exec(said)?.groups
  const label = (sound?.named ?? sound?.whole)?.trim()
  return label && !ACTING.test(label) ? { kind: 'cue', label, seconds: CUE_SECONDS, ...(/^[\x20-\x7e]+$/u.test(label) && { prompt: label }) } : undefined
}
