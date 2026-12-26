import type { Gender } from '../casting/gender'
import type { Mood } from '../story/mood'
import { genderNamed } from './voiceCard'

/**
 * The layout of a folder of voices: a folder for each voice, and in it a file for each mood.
 *
 *     صداها/سارا/معمولی.mp3    صداها/سارا/خوشحال.mp3    صداها/سارا/خوشحال ۲.mp3    Voices/Sara/sad.wav
 *
 * Voices may stand in a folder for women and one for men («صداها/زن/سارا/معمولی.mp3»).
 * A mood may be a folder too («سارا/غمگین/هر نامی.mp3»), or stand behind the name of the voice («سارا - غمگین.mp3»).
 */
const NAMES: Record<Mood, readonly string[]> = {
  neutral: ['معمولی', 'عادی', 'خنثی', 'neutral', 'normal'],
  happy: ['خوشحال', 'شاد', 'happy', 'cheerful'],
  excited: ['هیجان زده', 'هیجانی', 'excited'],
  sad: ['غمگین', 'ناراحت', 'sad'],
  afraid: ['ترسیده', 'ترسان', 'afraid', 'scared', 'fear', 'fearful'],
  angry: ['عصبانی', 'خشمگین', 'angry'],
  soft: ['آرام و زمزمه', 'آرام', 'آروم', 'زمزمه', 'soft', 'calm', 'whisper', 'gentle'],
}
const MOOD_OF = new Map((Object.keys(NAMES) as Mood[]).flatMap((mood) => NAMES[mood].map((name) => [name, mood] as const)))
/** What speaks for a voice that has no calm clip. */
const NEXT_TO_CALM: readonly Mood[] = ['soft', 'happy', 'sad', 'excited', 'afraid', 'angry']

const plain = (name: string) => name.normalize('NFC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c_]+/gu, ' ').trim()
const withoutEnding = (file: string) => file.replace(/\.[^./]+$/u, '')
/** «خوشحال ۲» and "happy (2)" are the second clips of a mood. */
const moodNamed = (name: string) => MOOD_OF.get(plain(name).replace(/[\s\-–(]*\p{Nd}+\)?$/u, '').toLowerCase())

export interface Placed<T> {
  file: T
  /** With its folders, as «صداها/سارا/خوشحال.mp3». */
  path: string
}
export interface FolderClip<T> extends Placed<T> {
  mood: Mood
  /** 0 for the clip that speaks; the others are kept as spare ones. */
  nth: number
}
export interface FolderVoice<T> {
  /** The same for all its clips: its folder. */
  place: string
  name: string
  /** Said by the folder that it is in. */
  gender?: Gender
  clips: FolderClip<T>[]
}

interface Place {
  name: string
  mood: Mood
  gender?: Gender
}

function placeOf(path: string): Place | undefined {
  const folders = path.split('/')
  const title = withoutEnding(folders.pop()!)
  const [folder, above] = [folders.at(-1), folders.at(-2)]
  const gender = folders.map(genderNamed).findLast(Boolean)
  const mood = moodNamed(title)
  if (mood) return folder ? { name: plain(folder), mood, gender } : undefined
  const said = /^(?<name>.+?)\s*[-–_،]\s*(?<mood>[^-–_،]+)$/u.exec(title)?.groups
  const behind = said && moodNamed(said.mood!)
  if (behind) return { name: plain(said.name!), mood: behind, gender }
  const inMood = folder && moodNamed(folder)
  return inMood && above ? { name: plain(above), mood: inMood, gender } : undefined
}

/** The voices that a folder holds, and the files that are something else. One file with the name of a mood is not a voice yet, unless it is the calm one. */
export function voicesIn<T>(files: readonly Placed<T>[]): { voices: FolderVoice<T>[]; others: Placed<T>[] } {
  const others: Placed<T>[] = []
  const found = files
    // Without the endings, so that «خوشحال.mp3» comes before «خوشحال ۲.mp3».
    .toSorted((a, b) => withoutEnding(a.path).localeCompare(withoutEnding(b.path), 'fa', { numeric: true }))
    .flatMap((placed) => {
      const place = placeOf(placed.path)
      if (!place) others.push(placed)
      return place ? [{ ...place, placed }] : []
    })
  const voices: FolderVoice<T>[] = []
  for (const [place, own] of Map.groupBy(found, ({ name, gender }) => `${name}${gender ? `-${gender}` : ''}`)) {
    const { name, gender } = own[0]!
    const moods = Map.groupBy(own, ({ mood }) => mood)
    if (!moods.has('neutral') && moods.size < 2) {
      others.push(...own.map(({ placed }) => placed))
      continue
    }
    if (!moods.has('neutral')) moods.set('neutral', [moods.get(NEXT_TO_CALM.find((mood) => moods.has(mood))!)![0]!])
    voices.push({ place, name, gender, clips: [...moods].flatMap(([mood, clips]) => clips.map(({ placed }, nth) => ({ ...placed, mood, nth }))) })
  }
  return { voices, others }
}
