import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { Dictionaries } from '@/application/dictionary'
import { newProject, type Project } from '@/application/project'
import type { Samples } from '@/domain/audio/signal'
import type { Asset } from '@/domain/library/asset'
import { fromInt16, toInt16 } from '../audio/codec'

const STORY = 'story.json'
const LIBRARY = 'library.json'
const SOUND = '$sound'

/** Anything with sounds in it as one file. */
function packed(content: object, name: string): Blob {
  const files: Zippable = {}
  const text = JSON.stringify(content, (_, value: unknown) => {
    if (!(value instanceof Float32Array)) return value
    const name = `sounds/${Object.keys(files).length}.pcm`
    files[name] = new Uint8Array(toInt16(value as Float32Array<ArrayBuffer>).buffer)
    return { [SOUND]: name }
  })
  return new Blob([zipSync({ ...files, [name]: strToU8(text) }, { level: 0 })], { type: 'application/zip' })
}

function unpacked(bytes: Uint8Array, name: string): unknown {
  const files = unzipSync(bytes)
  if (!files[name]) throw new Error('این فایل پشتیبان قصه‌ساز نیست.')
  return JSON.parse(strFromU8(files[name]), (_, value: unknown) => {
    const sound = value && typeof value === 'object' && SOUND in value ? String(value[SOUND]) : ''
    return sound ? fromInt16(new Int16Array(files[sound]!.slice().buffer)) : value
  })
}

/** A whole story in one file: its text, voices, takes and settings, and how the user wants words to be said. */
export const pack = (project: Project, dictionaries?: Dictionaries) => packed({ ...project, dictionaries }, STORY)
/** The story of a file, as a new one beside those that are here. */
export function unpack(bytes: Uint8Array, id: string): { project: Project; dictionaries: Partial<Dictionaries> } {
  const { dictionaries = {}, ...project } = unpacked(bytes, STORY) as Project & { dictionaries?: Dictionaries }
  return { project: { ...newProject(id), ...project, id, changedAt: Date.now() }, dictionaries }
}

/** The user's sounds with their descriptions, to take them to another computer. */
export type LibraryBackup = { asset: Asset; sound?: Samples }[]
export const packLibrary = (library: LibraryBackup) => packed(library, LIBRARY)
export const unpackLibrary = (bytes: Uint8Array) => unpacked(bytes, LIBRARY) as LibraryBackup
