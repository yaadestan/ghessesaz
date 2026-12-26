import type { Samples } from '@/domain/audio/signal'
import { toInt16 } from './codec'

/** A name for something by its content: the same bytes have the same name. */
export const digest = async (bytes: BufferSource) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('')

export const fingerprint = (sound: Samples) => digest(toInt16(sound))
