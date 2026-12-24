/** Words marked in place through the CSS Custom Highlight API; style.css says how. Older browsers show no marks. */
const NAMES = ['known-word', 'acting-tag'] as const
const highlights = 'highlights' in CSS ? NAMES.map((name) => {
  const highlight = new Highlight()
  CSS.highlights.set(name, highlight)
  return highlight
}) : undefined

/** Marks the known words and the acting tags of an element, and returns what takes the marks away. */
export function markWords(element: HTMLElement, known: ReadonlySet<string>): () => void {
  const node = element.firstChild
  if (!highlights || !(node instanceof Text)) return () => {}
  const made: [Highlight, Range][] = []
  const mark = (highlight: Highlight, { index, 0: found }: RegExpExecArray) => {
    const range = new Range()
    range.setStart(node, index)
    range.setEnd(node, index + found.length)
    highlight.add(range)
    made.push([highlight, range])
  }
  for (const word of node.data.matchAll(/[\p{L}\p{M}\u200c]+/gu)) if (known.has(word[0])) mark(highlights[0]!, word)
  for (const tag of node.data.matchAll(/\[[^\]]*\]/gu)) mark(highlights[1]!, tag)
  return () => made.forEach(([highlight, range]) => highlight.delete(range))
}
