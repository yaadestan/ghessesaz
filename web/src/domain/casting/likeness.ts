import type { Mood } from '../story/mood'

/** Who a sound is spoken by, as a direction in space of length 1. */
export type VoicePrint = Float32Array<ArrayBuffer>

/** From about 0 for two people to 1 for the same sound. Measured: other characters 0 to 0.3, similar women 0.65, the same clip in another mood 0.55 to 0.7. */
export const likeness = (one: VoicePrint, other: VoicePrint) => one.reduce((sum, x, i) => sum + x * other[i]!, 0)

/** A clip of another mood that is less like the calm one is probably heard as somebody else. */
export const SAME_CLIP = 0.6
/** The same for a take beside the settled voice it was made from; a listener called takes of 0.45 the same person and those of 0.2 another. */
export const SAME_VOICE = 0.5

/** What a voice says while the program looks for the way of speaking that the model can keep up. */
export const SETTLING: Record<Mood, readonly string[]> = {
  neutral: ['سرش رو چرخوند. یه دستش رو بالا آورد. بعد اون یکی دستش رو.', 'یه سبد آورد. توی سبد، چراغ‌های کوچولوی رنگی برق می‌زدن.', 'باید همه‌ی این‌ها رو با هم ببریم توی باغ. کمکم می‌کنی؟'],
  happy: ['آفرین! همه‌شون پیدا شدن! هیچ‌کدوم گم نشده! چقدر خوب!', 'سلام! چه روز قشنگیه! بیاین با هم بریم توی باغ!'],
  excited: ['وای! روشن شد! همه‌شون روشن شدن! ببینین چقدر قشنگه!', 'پیداش کردم! خودم پیداش کردم! بیاین ببینین!'],
  sad: ['من بلد نیستم… هر کاری می‌کنم درست نمی‌شه…', 'همه‌شون گم شدن… حالا جشن چی می‌شه…'],
  afraid: ['وای… از دستم افتاد… نکنه شکسته باشه…', 'این صدای چی بود… نکنه کسی اون‌جاست…'],
  angry: ['بسه دیگه! چند بار بگم به این‌ها دست نزنین!', 'نه! این مال منه! همین الان بذارش سر جاش!'],
  soft: ['غصه نخور. اول آروم می‌گردیم، بعد پیداشون می‌کنیم.', 'چقدر ستاره! بیا آروم از اول بشمریم، یکی یکی.'],
}
