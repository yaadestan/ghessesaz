/** As much Markdown as README.md and CHANGELOG.md use, so that the site and the repository say the same from one text. */
export interface Piece {
  text: string
  kind: 'text' | 'strong' | 'code' | 'link'
  href?: string
}
export type Block =
  | { kind: 'heading'; level: number; text: string; id: string }
  | { kind: 'paragraph'; pieces: Piece[] }
  | { kind: 'list'; items: Piece[][] }
  | { kind: 'table'; head: Piece[][]; rows: Piece[][][] }

const REPOSITORY = 'https://github.com/yaadestan/ghessesaz'
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/gu

const addressOf = (href: string) => (/^https?:/u.test(href) ? href : href.startsWith('#') ? `${REPOSITORY}${href}` : `${REPOSITORY}/blob/main/${href}`)

export function piecesOf(text: string): Piece[] {
  const pieces: Piece[] = []
  let done = 0
  for (const { index, 0: whole, 1: strong, 2: code, 3: label, 4: href } of text.matchAll(INLINE)) {
    if (index > done) pieces.push({ kind: 'text', text: text.slice(done, index) })
    if (strong) pieces.push({ kind: 'strong', text: strong })
    else if (code) pieces.push({ kind: 'code', text: code })
    else pieces.push({ kind: 'link', text: label!, href: addressOf(href!) })
    done = index + whole.length
  }
  if (done < text.length) pieces.push({ kind: 'text', text: text.slice(done) })
  return pieces
}

const cells = (row: string) => row.trim().replace(/^\||\|$/gu, '').split('|').map((cell) => piecesOf(cell.trim()))

export function blocksOf(markdown: string): Block[] {
  const blocks: Block[] = []
  for (const part of markdown.replace(/\r/gu, '').split(/\n{2,}|\n(?=#)|(?<=^#.*)\n/mu)) {
    const lines = part.split('\n').filter((line) => line.trim())
    const [first] = lines
    if (!first) continue
    const heading = /^(#+) (.+)$/u.exec(first)
    if (heading) blocks.push({ kind: 'heading', level: heading[1]!.length, text: heading[2]!, id: heading[2]!.replace(/[^\p{L}\p{N}]+/gu, '-') })
    else if (first.startsWith('- ')) blocks.push({ kind: 'list', items: lines.map((line) => piecesOf(line.replace(/^- /u, ''))) })
    else if (first.startsWith('|')) blocks.push({ kind: 'table', head: cells(first), rows: lines.slice(2).map(cells) })
    else blocks.push({ kind: 'paragraph', pieces: piecesOf(lines.join(' ')) })
  }
  return blocks
}

/** The part under a heading of the second level, without that heading. */
export function sectionOf(markdown: string, title: string): string {
  const [, rest = ''] = markdown.replace(/\r/gu, '').split(`\n## ${title}\n`)
  return rest.split(/\n## /u)[0]!.trim()
}
