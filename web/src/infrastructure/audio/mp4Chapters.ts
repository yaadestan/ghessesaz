import type { Chapter } from '@/domain/production/chapters'

/**
 * Chapter marks in an MP4 file, in both forms that players read: a text track that the sound refers to (Apple Books and most
 * others) and Nero's list `chpl`. The file must end with its `moov` box, so that nothing before it has to move.
 */

type Bytes = Uint8Array<ArrayBuffer>
interface Box {
  type: string
  whole: Bytes
  body: Bytes
}

const joined = (parts: readonly Bytes[]): Bytes => {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
const u8 = (...values: number[]): Bytes => new Uint8Array(values)
const u16 = (...values: number[]): Bytes => u8(...values.flatMap((value) => [value >>> 8, value]))
const u32 = (...values: number[]): Bytes => u8(...values.flatMap((value) => [value >>> 24, value >>> 16, value >>> 8, value]))
const latin = (text: string): Bytes => Uint8Array.from(text, (letter) => letter.charCodeAt(0))
const utf8 = (text: string): Bytes => new Uint8Array(new TextEncoder().encode(text))
const box = (type: string, ...content: Bytes[]): Bytes => {
  const body = joined(content)
  return joined([u32(body.length + 8), latin(type), body])
}
/** A box with a version and flags. */
const full = (type: string, version: number, flags: number, ...content: Bytes[]) => box(type, u32(version * 0x1000000 + flags), ...content)

export function boxesOf(bytes: Bytes): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const found: Box[] = []
  for (let at = 0; at + 8 <= bytes.length; ) {
    const small = view.getUint32(at)
    const header = small === 1 ? 16 : 8
    const size = small === 1 ? Number(view.getBigUint64(at + 8)) : small || bytes.length - at
    if (size < header) break
    found.push({ type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), whole: bytes.subarray(at, at + size), body: bytes.subarray(at + header, at + size) })
    at += size
  }
  return found
}
const child = (boxes: readonly Box[], type: string) => boxes.find((known) => known.type === type)

/** A title of at most so many bytes, cut between two letters. */
function short(title: string, most = 255): Bytes {
  let letters = [...title]
  while (utf8(letters.join('')).length > most) letters = letters.slice(0, -1)
  return utf8(letters.join(''))
}

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
const MILLISECONDS = 1000

/** A track with the names of the chapters, one sample each. It is not switched on: it is read, not shown. */
function textTrack(id: number, duration: number, marks: readonly { title: Bytes; time: number }[], sizes: readonly number[], offset: number): Bytes {
  const description = box('text', u8(0, 0, 0, 0, 0, 0), u16(1), u32(1, 1), u16(0, 0, 0), u16(0, 0, 0, 0), u32(0, 0), u16(1, 0), u8(0), u16(0), u16(0, 0, 0), u8(0))
  const table = box('stbl',
    full('stsd', 0, 0, u32(1), description),
    full('stts', 0, 0, u32(marks.length), ...marks.map(({ time }) => u32(1, time))),
    full('stsc', 0, 0, u32(1, 1, marks.length, 1)),
    full('stsz', 0, 0, u32(0, sizes.length, ...sizes)),
    full('stco', 0, 0, u32(1, offset)),
  )
  const length = marks.reduce((sum, { time }) => sum + time, 0)
  return box('trak',
    full('tkhd', 0, 2, u32(0, 0, id, 0, duration, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(0, 0)),
    box('mdia',
      full('mdhd', 0, 0, u32(0, 0, MILLISECONDS, length), u16(0x55c4, 0)),
      full('hdlr', 0, 0, u32(0), latin('text'), u32(0, 0, 0), latin('Chapters\0')),
      box('minf',
        box('gmhd', full('gmin', 0, 0, u16(0x40, 0x8000, 0x8000, 0x8000, 0, 0)), box('text', MATRIX)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        table,
      ),
    ),
  )
}

/** The same file as an audiobook with these chapters. */
export function withChapters(file: Bytes, chapters: readonly Chapter[]): Bytes {
  const top = boxesOf(file)
  const moov = top.at(-1)
  const kind = child(top, 'ftyp')
  if (moov?.type !== 'moov' || !kind) throw new Error('unexpected MP4 layout')
  const before = file.slice(0, file.length - moov.whole.length)
  before.set(latin('M4B '), 8) // the major brand
  if (!chapters.length) return joined([before, moov.whole])

  const parts = boxesOf(moov.body)
  const header = child(parts, 'mvhd')!.whole.slice()
  const view = new DataView(header.buffer)
  const long = header[8] === 1
  const duration = long ? Number(view.getBigUint64(32)) : view.getUint32(24)
  const id = view.getUint32(header.length - 4) // the next free track
  view.setUint32(header.length - 4, id + 1)

  const starts = chapters.map(({ from }) => Math.round(from * MILLISECONDS))
  const marks = chapters.map(({ title, to }, i) => ({ title: short(title), time: (starts[i + 1] ?? Math.round(to * MILLISECONDS)) - starts[i]! }))
  // Each name with its length, and a word that it is UTF-8.
  const samples = marks.map(({ title }) => joined([u16(title.length), title, box('encd', u32(0x100))]))
  const names = box('mdat', ...samples)

  const sound = parts.find(({ type }) => type === 'trak')!
  const [head, ...rest] = boxesOf(sound.body)
  const referred = box('trak', head!.whole, box('tref', box('chap', u32(id))), ...rest.map(({ whole }) => whole))
  const listed = marks.slice(0, 255)
  const list = full('chpl', 1, 0, u32(0), u8(listed.length), ...listed.flatMap(({ title }, i) => [u32(Math.floor((starts[i]! * 10_000) / 2 ** 32), (starts[i]! * 10_000) % 2 ** 32), u8(title.length), title]))
  const user = child(parts, 'udta')

  return joined([
    before,
    names,
    box('moov',
      header,
      ...parts.flatMap((part) => (part === sound ? [referred, textTrack(id, duration, marks, samples.map(({ length }) => length), before.length + 8)] : part.type === 'mvhd' || part === user ? [] : [part.whole])),
      box('udta', ...(user ? [user.body] : []), list),
    ),
  ])
}
