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
export const MUSIC_DOLLARS = 0.15 // a minute, on the price list of the ElevenLabs API
/** How closely ElevenLabs follows the words of a sound effect; less gives more surprise. */
export const INFLUENCES = [[0.1, 'آزادتر'], [0.3, 'معمولی'], [0.7, 'دقیقاً همین']] as const
/** How many versions can be made at once, to choose from. Each one is paid for. */
export const VERSIONS = [1, 2, 3] as const

/** Seconds that can be asked for, from and to. */
export const LENGTHS: Record<Makeable, [number, number]> = { music: [5, 300], effect: [0.5, 30], ambience: [10, 30] }
