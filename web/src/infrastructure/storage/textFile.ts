import { strFromU8, unzipSync } from 'fflate'

/** A part of a book: a chapter, or all of it. */
export interface TextPart {
  title: string
  text: string
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', zwnj: '\u200c', laquo: '«', raquo: '»', hellip: '…', mdash: '—', ndash: '–' }
const unescaped = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (all, decimal?: string, hex?: string, name?: string) => (name ? (NAMED[name] ?? all) : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex!, 16))))
const attribute = (tag: string, name: string) => unescaped(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'u').exec(tag)?.[1] ?? '')
const tidy = (text: string) =>
  unescaped(text)
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/gu, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()

/** The paragraphs of a Word file. */
function ofWord(files: Record<string, Uint8Array>): TextPart[] {
  const xml = strFromU8(files['word/document.xml']!).replace(/<w:p [^>]*\/>/gu, '') // empty ones
  const paragraphs = xml.match(/<w:p[ >].*?<\/w:p>/gsu) ?? []
  const text = paragraphs.map((paragraph) => [...paragraph.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(br|tab)\b/gu)].map(([, words, space]) => words ?? (space === 'br' ? '\n' : ' ')).join(''))
  return [{ title: '', text: tidy(text.join('\n')) }]
}

function ofPage(html: string): string {
  const body = /<body[^>]*>(.*)<\/body>/su.exec(html)?.[1] ?? html
  return tidy(
    body
      .replace(/<(script|style)\b.*?<\/\1>/gsu, '')
      .replace(/\s+/gu, ' ')
      .replace(/<br\b[^>]*>|<\/(?:p|div|h[1-6]|li|blockquote|section|tr)>/gu, '\n')
      .replace(/<[^>]+>/gu, ''),
  )
}

/** The pages of an EPUB in the order in which they are read; those without a story, like the cover, are left out. */
function ofBook(files: Record<string, Uint8Array>): TextPart[] {
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : '')
  const index = attribute(/<rootfile\b[^>]*>/u.exec(read('META-INF/container.xml'))?.[0] ?? '', 'full-path')
  const book = read(index)
  const places = new Map([...book.matchAll(/<(?:\w+:)?item\b[^>]*>/gu)].map(([tag]) => [attribute(tag, 'id'), attribute(tag, 'href')]))
  const LEAST = 80 // letters
  return [...book.matchAll(/<(?:\w+:)?itemref\b[^>]*>/gu)].flatMap(([tag]) => {
    const html = read(decodeURIComponent(new URL(places.get(attribute(tag, 'idref')) ?? '', `file:///${index}`).pathname.slice(1)))
    const text = ofPage(html)
    const heading = /<h[1-3]\b[^>]*>(.*?)<\/h[1-3]>/su.exec(html)?.[1]
    return text.length < LEAST ? [] : [{ title: heading ? ofPage(heading).replaceAll('\n', ' ') : text.split('\n')[0]!.slice(0, 40), text }]
  })
}

/** Older Windows programs write Persian in UTF-16 or in the Arabic code page. */
function decoded(file: Uint8Array): string {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file)
  if (file[0] === 0xfe && file[1] === 0xff) return new TextDecoder('utf-16be').decode(file)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file)
  } catch {
    return new TextDecoder('windows-1256').decode(file)
  }
}

/** The text of a plain, Word or EPUB file, in its parts. */
export function textOf(file: Uint8Array): TextPart[] {
  const isZip = file[0] === 0x50 && file[1] === 0x4b
  if (!isZip) {
    if (strFromU8(file.subarray(0, 5), true) === '%PDF-') throw new Error('PDF ترتیب حرف‌های فارسی را نگه نمی‌دارد. فایل Word یا EPUB همین متن را بیاور، یا متنش را کپی کن.')
    return [{ title: '', text: decoded(file) }]
  }
  const files = unzipSync(file, { filter: ({ name }) => /\.(?:xml|opf|x?html?)$/u.test(name) })
  const parts = files['word/document.xml'] ? ofWord(files) : files['META-INF/container.xml'] ? ofBook(files) : []
  if (!parts.some(({ text }) => text)) throw new Error('در این فایل متنی پیدا نکردم. فایل متنی، Word یا EPUB بیاور.')
  return parts
}
