import type { Score } from '../production/timeline'
import { normalizeCharacters } from '../text/persian'
import { sameCharacter } from './attribution'
import { moodFromDirection, type Mood } from './mood'

/** What the voice of a character is like, and what it says in the clip of a mood. */
export interface VoiceNote {
  /** In English, for a voice designer. */
  description?: string
  lines: Partial<Record<Mood, string>>
}
export interface MusicNote {
  name: string
  seconds: number
  /** In English, for a composer. */
  prompt: string
}
/** What a script says besides the story: how its voices and its music should be made. */
export interface Notes {
  voices: Record<string, VoiceNote>
  music: Partial<Record<Score, MusicNote>>
}
export const NO_NOTES: Notes = { voices: {}, music: {} }

/** The names of the places of music in a script. */
export const MUSIC_PLACES: Record<Score, string> = { intro: 'شروع', music: 'زیر قصه', outro: 'پایان' }

const VOICE = /^@\s*([^|()（）]{1,40}?)\s*(?:[(（]([^)）]*)[)）])?\s*\|\s*(.+)$/u
const MUSIC = new RegExp(`^%\\s*(${Object.values(MUSIC_PLACES).join('|')})\\s*\\|\\s*([^|]*?)\\s*\\|\\s*(\\d+(?:\\.\\d+)?)\\s*\\|\\s*(.+)$`, 'u')
export const isNote = (line: string) => /^[@%]/u.test(line)
export const isGoodNote = (line: string) => (line.startsWith('@') ? [undefined, true].includes(moodIn(line)) && VOICE.test(line) : MUSIC.test(line))
/** Whether the mood that a line names is known; nothing when it names none. */
function moodIn(line: string): boolean | undefined {
  const mood = VOICE.exec(line)?.[2]
  return mood === undefined ? undefined : Boolean(moodFromDirection(mood))
}

/**
 * Reads the notes of a script: «@ گرگ | deep, gravelly voice…» (a voice), «@ گرگ (عصبانی) | [furious] وایسا!» (what it says in a mood's clip),
 * «% شروع | نام | 12 | playful santur…» (music at the start, under the story or at the end).
 */
export function parseNotes(source: string, characters: readonly string[]): Notes {
  const notes: Notes = { voices: {}, music: {} }
  for (const line of normalizeCharacters(source).split('\n').map((one) => one.replaceAll('**', '').trim())) {
    const music = MUSIC.exec(line)
    if (music) {
      const place = (Object.keys(MUSIC_PLACES) as Score[]).find((score) => MUSIC_PLACES[score] === music[1])!
      notes.music[place] = { name: music[2]! || `آهنگ ${music[1]}`, seconds: Number(music[3]), prompt: music[4]!.trim() }
      continue
    }
    const voice = VOICE.exec(line)
    if (!voice) continue
    const name = sameCharacter(voice[1]!.trim(), [...characters])
    const note = (notes.voices[name] ??= { lines: {} })
    if (voice[2] === undefined) note.description = voice[3]!.trim()
    else {
      const mood = moodFromDirection(voice[2])
      if (mood) note.lines[mood] = voice[3]!.trim()
    }
  }
  return notes
}
