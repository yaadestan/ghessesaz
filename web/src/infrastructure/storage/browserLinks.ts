import type { LinkMemory, Links } from '@/application/keepOnDisk'

const KEY = 'ghessesaz-kept'

/** What this browser knows about the copies on disk. Cleared with the stories, which is right. */
export const browserLinks: LinkMemory = {
  read() {
    let found: Partial<Links> = {}
    try {
      found = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Links>
    } catch {
      // A broken entry counts as none.
    }
    return { stories: {}, assets: {}, ...found }
  },
  write: (links) => localStorage.setItem(KEY, JSON.stringify(links)),
}
