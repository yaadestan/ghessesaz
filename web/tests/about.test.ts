import { expect, it } from 'vitest'
import { blocksOf, piecesOf, sectionOf } from '@/ui/about/markdown'
import { ABOUT, VERSIONS } from '@/ui/about/texts'

it('reads the Markdown that the README uses', () => {
  expect(blocksOf('### الف\n\n- **ب:** پ\n- ت\n\n| ث | ج |\n| --- | --- |\n| `چ` | [ح](docs/a.md) |').map(({ kind }) => kind)).toEqual(['heading', 'list', 'table'])
  expect(piecesOf('با [ح](docs/a.md)!')).toEqual([
    { kind: 'text', text: 'با ' },
    { kind: 'link', text: 'ح', href: 'https://github.com/yaadestan/ghessesaz/blob/main/docs/a.md' },
    { kind: 'text', text: '!' },
  ])
  expect(sectionOf('# x\n\n## a\n\none\n\n## b\n\ntwo\n', 'a')).toBe('one')
})
it('the pages have what they are about', () => {
  for (const { blocks } of ABOUT) expect(blocks.length).toBeGreaterThan(0)
  expect(VERSIONS[0]!.blocks.length).toBeGreaterThan(1)
  const left = JSON.stringify([ABOUT, VERSIONS])
  expect(left).not.toMatch(/\*\*|\]\(/u)
})
