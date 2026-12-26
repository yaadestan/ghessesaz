import type { Placed } from '@/domain/library/voiceFolder'

/** Files that were chosen, each with the folders that it was in. */
export const chosenFiles = (files: Iterable<File>): Placed<File>[] => [...files].map((file) => ({ file, path: file.webkitRelativePath || file.name }))

async function within(entry: FileSystemEntry): Promise<Placed<File>[]> {
  if (entry.isFile) return [{ file: await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)), path: entry.fullPath.replace(/^\//u, '') }]
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const found: Placed<File>[] = []
  // A folder is told in parts of at most 100.
  for (;;) {
    const part = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (!part.length) return found
    for (const one of part) found.push(...(await within(one)))
  }
}

/** What was dropped on the page, also from inside of folders. */
export function droppedFiles(data: DataTransfer): Promise<Placed<File>[]> {
  // The browser forgets the entries when the event is over, so all are taken before anything is waited for.
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry() ?? [])
  return entries.length ? Promise.all(entries.map(within)).then((all) => all.flat()) : Promise.resolve(chosenFiles(data.files))
}
