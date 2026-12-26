import changelog from '../../../../CHANGELOG.md?raw'
import readme from '../../../../README.md?raw'
import { blocksOf, sectionOf, type Block } from './markdown'

export interface Version {
  title: string
  blocks: Block[]
}
/** The newest first. */
export const VERSIONS: readonly Version[] = changelog.replace(/\r/gu, '').split(/\n## /u).slice(1).map((part) => {
  const [title = '', ...rest] = part.split('\n')
  return { title, blocks: blocksOf(rest.join('\n')) }
})

/** What the program can do, what it is made of and where it ends. */
export const ABOUT: readonly { title: string; blocks: Block[] }[] = ['امکانات', 'مدل‌ها و فناوری‌ها', 'حد و مرزها'].map((title) => ({ title, blocks: blocksOf(sectionOf(readme, title)) }))
