/** Pokka with the characters' clips, or ElevenLabs with the voices it made for them. */
export type PerformerName = 'pokka' | 'elevenlabs'

/**
 * Notes for the actor inside a line, which only ElevenLabs understands: `[laughs]` colours what follows it,
 * and an IPA spelling between slashes after a word says how that word sounds: «کرم /keɾm/».
 */
const TAG = /\[[^\]]*\]/gu
const SOUND_OF_WORD = /(?<![\p{L}\p{M}\u200c])([\p{L}\p{M}\u200c]+)\s*(\/[^/\s\u0600-\u06ff]+\/)/gu

export const hasNotes = (text: string) => text !== plainText(text)

/** The words alone, as they are shown, read by Pokka and compared with what the recogniser hears. */
export const plainText = (text: string) =>
  text.replace(TAG, ' ').replace(SOUND_OF_WORD, '$1').replace(/\s+/gu, ' ').replace(/ (?=[،؛.!؟…])/gu, '').trim()

/** The line as ElevenLabs should get it: the tags stay, and a word with an IPA spelling is replaced by it. */
export const actedText = (text: string) => text.replace(SOUND_OF_WORD, '$2')
