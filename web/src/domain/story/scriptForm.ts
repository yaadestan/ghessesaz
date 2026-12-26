/** The forms of a line in a script, for reading, reviewing and repairing it. */

/** A line without what chat assistants put around it: bold names and bullets. */
export const bareLine = (line: string) => line.replaceAll('**', '').trim().replace(/^[-–—•]\s+/u, '')

/** «گرگ: سلام», «گرگ (ترسیده): سلام», «گرگ [ترسیده]: سلام»; not «ساعت ۱۰:۳۰ بود». */
export const SPOKEN = /^([^:«»"“”.!?؟…[\]]{1,40}?)\s*(?:[(（[]([^)）\]]*)[)）\]])?\s*:(?!(?<=\p{Nd}:)\p{Nd})\s*(.+)$/u
/** Notes, pauses, sounds, comments. */
export const OTHER = /^(?:@|%|#|```|~\s*[\p{Nd}.٫]*$|\*\s*[^|\s]|&)/u
export const LONGEST_LINE = 200 // letters; the prompt asks for 150
