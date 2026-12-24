import { resampled } from '@/domain/audio/resample'
import type { Samples } from '@/domain/audio/signal'

/** 24 kHz to the recogniser's 16 kHz. */
export const to16k = (sound: Samples): Samples => resampled(sound, 1.5, 0, Math.floor((sound.length * 2) / 3))
