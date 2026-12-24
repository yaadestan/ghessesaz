import type { PerformerName } from '@/domain/story/delivery'
import { respell, type Replacement, type Spot } from '@/domain/text/lexicon'
import { isIpa } from '@/domain/text/phonemes'
import { POKKA_SPELLINGS } from '@/domain/text/pronunciation'

/** How words are spelled for the voice: other letters, vowel marks, or IPA between slashes. The reader never sees it. */
export type Dictionary = readonly Replacement[]
export type Dictionaries = Record<PerformerName, Replacement[]>

/** What the program knows itself. Each performer misreads other words, so each has its own dictionary. */
export const BUILT_IN: Record<PerformerName, Dictionary> = { pokka: POKKA_SPELLINGS, elevenlabs: [] }

/** The words of the program and those of the user, whose spelling counts when both have a word. */
export const dictionaryOf = (performer: PerformerName, own: Dictionaries): Dictionary =>
  [...BUILT_IN[performer].filter(({ word }) => !own[performer].some((mine) => mine.word === word)), ...own[performer]]
    // Several words together come before one of them.
    .toSorted((a, b) => b.word.length - a.word.length)

/** What should be heard. IPA says how a word sounds, not another word, so the word itself stays. */
export const heardText = (text: string, dictionary: Dictionary, spots: readonly Spot[] = []) => respell(text, dictionary.filter(({ use }) => !isIpa(use)), spots.map((spot) => (isIpa(spot.use) ? { ...spot, use: spot.word } : spot)))
