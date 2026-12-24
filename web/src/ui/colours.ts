import { NARRATOR } from '@/domain/story/story'

/** Ink colours of the characters, readable on the white sheet; the narrator is plain ink. */
const INKS = ['#b3205f', '#c24400', '#00717a', '#6a2fb0', '#1d5dbb', '#4f6b14', '#8a4b00', '#a3126b']

export const inkOf = (character: string, characters: readonly string[]) =>
  character === NARRATOR ? 'var(--ink)' : INKS[characters.filter((name) => name !== NARRATOR).indexOf(character) % INKS.length]
