import type { Phoneme } from '@/domain/text/phonemes'

/** The familiar word of a phoneme as a sound: public/phonemes/<code points of the phoneme>.mp3 */
export const phonemeSound = ({ ipa }: Pick<Phoneme, 'ipa'>) => `phonemes/${[...ipa].map((c) => c.codePointAt(0)!.toString(16)).join('-')}.mp3`
