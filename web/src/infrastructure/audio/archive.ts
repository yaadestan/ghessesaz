import { strToU8, zipSync } from 'fflate'
import type { ExportedFile } from '@/application/exportStory'
import { wav } from './codec'

/** One file with everything in it. Sound hardly shrinks, so nothing is compressed. */
export async function archive(files: readonly ExportedFile[]): Promise<Blob> {
  const contents = await Promise.all(
    files.map(async (file) => [file.path, 'text' in file ? strToU8(file.text) : new Uint8Array(await wav(file.sound).arrayBuffer())] as const),
  )
  return new Blob([zipSync(Object.fromEntries(contents), { level: 0 })], { type: 'application/zip' })
}
