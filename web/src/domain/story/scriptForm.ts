/** The forms of a line in a script, for reading, reviewing and repairing it. */

/** Also without «>» and «1.», which stand before names in some answers. */
const withoutBold = (line: string) => line.replaceAll('**', '').trim().replace(/^(?:>\s*)+/u, '').replace(/^\p{Nd}{1,3}[.)]\s+(?=[^:«.!؟?]{1,40}:)/u, '')
const BULLET = /^[-–—•]\s+/u
/** A dash also begins what somebody says: «- سلام». */
export const hasBullet = (line: string) => BULLET.test(withoutBold(line))
/** A line without what chat assistants put around it: bold names and bullets. */
export const bareLine = (line: string) => withoutBold(line).replace(BULLET, '')

/** «گرگ: سلام», «گرگ (ترسیده): سلام», «گرگ [ترسیده]: سلام»; not «ساعت ۱۰:۳۰ بود». */
export const SPOKEN = /^([^:«»"“”.!?؟…[\]]{1,40}?)\s*(?:[(（[]([^)）\]]*)[)）\]])?\s*:(?!(?<=\p{Nd}:)\p{Nd})\s*(.+)$/u
const NUMBER = '(?:\\p{Nd}+|اول|یکم|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|آخر|پایانی)'
/** «صحنهٔ اول: جنگل»: for the eye, and nobody speaks it. */
export const SCENE = new RegExp(`^(?:صحنه|پرده|scene|act)(?:ٔ|\u200cی| ی)?\\s*${NUMBER}\\s*(?:[:،,.–—-].*)?$|^(?:صحنه|شخصیت‌?ها|نقش‌?ها|بازیگران|characters|scene)\\s*:`, 'iu')
/** «فصل اول: جنگل» is read, but «فصل اول» is nobody's name. */
export const CHAPTER = new RegExp(`^(?:فصل|بخش|قسمت|chapter|part)(?:ٔ|\u200cی| ی)?\\s*${NUMBER}$`, 'iu')
/** «عنوان: روباه زیرک» names the story. */
export const TITLED = /^(?:عنوان|نام (?:قصه|داستان|نمایش)|title)\s*:/iu
/** Notes, pauses, sounds, comments, headings. */
export const OTHER = new RegExp(`^(?:@|%|#|\`\`\`|~\\s*[\\p{Nd}.٫]*$|\\*\\s*[^|\\s]|&)|${SCENE.source}|${TITLED.source}`, 'iu')
export const LONGEST_LINE = 200 // letters; the prompt asks for 150
