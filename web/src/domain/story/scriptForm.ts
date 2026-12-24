/** The form of a line in an assistant's script, for reviewing and repairing it. scriptParser.ts reads more forms than these. */
export const SPOKEN = /^([^:«»"“”.!?؟…[\]]{1,40}?)\s*(?:[(（]([^)）]*)[)）])?\s*:\s*(.+)$/u
/** Notes, pauses, sounds, comments. */
export const OTHER = /^(?:@|%|#|```|~\s*[\d.]*$|\*\s*[^|\s]|&)/u
export const LONGEST_LINE = 200 // letters; the prompt asks for 150
