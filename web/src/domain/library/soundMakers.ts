import type { Makeable } from './soundBrief'

/** Who can make a sound from a description. */
export const SOUND_MAKERS = {
  computer: 'روی همین کامپیوتر، رایگان',
  fal: 'fal.ai، ارزان',
  elevenlabs: 'ElevenLabs',
} as const
/** As a tag of a sound, to find it by its maker. */
export const MAKER_TAGS = { computer: 'Stable Audio', fal: 'Stable Audio', elevenlabs: 'ElevenLabs' } as const
export type SoundMaker = keyof typeof SOUND_MAKERS
export const SOUND_MAKER_IDS = Object.keys(SOUND_MAKERS) as SoundMaker[]

/** What a sound costs, about; the real price depends on the plan. */
export const CREDITS_A_SECOND = 40 // of ElevenLabs, for a sound effect
export const FAL_CENTS = 2.2 // of a dollar, for a sound of any length

/** Seconds that can be asked for, from and to. */
export const LENGTHS: Record<Makeable, [number, number]> = { music: [5, 120], effect: [0.3, 15], ambience: [10, 30] }
