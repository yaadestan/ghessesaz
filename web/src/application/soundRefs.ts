/** JSON in which each sound stands aside: `{"$sound": name}` in its place. Backup files and the copies on disk are written so. */
import type { Samples } from '@/domain/audio/signal'

const SOUND = '$sound'
const nameOf = (value: unknown) => (value && typeof value === 'object' && SOUND in value ? String(value[SOUND]) : '')

export const soundsApart = (content: object, name: (sound: Samples) => string): string =>
  JSON.stringify(content, (_, value: unknown) => (value instanceof Float32Array ? { [SOUND]: name(value as Samples) } : value))

export const soundsBack = (text: string, sound: (name: string) => Samples): unknown => JSON.parse(text, (_, value: unknown) => (nameOf(value) ? sound(nameOf(value)) : value))

export function soundNames(text: string): string[] {
  const names = new Set<string>()
  JSON.parse(text, (_, value: unknown) => (nameOf(value) && names.add(nameOf(value)), value))
  return [...names]
}

/** Gives the sounds of a text other names. What a user wrote cannot look like this: its quotes are escaped. */
export const renamed = (text: string, name: (old: string) => string) => text.replace(/\{"\$sound":"([^"\\]*)"\}/gu, (_, old: string) => `{"${SOUND}":"${name(old)}"}`)
