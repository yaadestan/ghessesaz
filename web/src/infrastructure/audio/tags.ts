import type { Chapter } from '@/domain/production/chapters'

/** What a player shows about a file. */
export interface Tags {
  title: string
  author?: string
  /** A picture as a data address. */
  cover?: string
  chapters: readonly Chapter[]
  /** What is said. */
  text?: string
}

type Bytes = Uint8Array<ArrayBuffer>
const joined = (parts: readonly Bytes[]): Bytes => {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}
const latin = (text: string): Bytes => Uint8Array.from(text, (letter) => letter.charCodeAt(0))
/** UTF-16 with its mark, the only form of Persian that ID3v2.3 has. */
function wide(text: string): Bytes {
  const units = new Uint16Array(text.length + 1)
  units[0] = 0xfeff
  for (let i = 0; i < text.length; i++) units[i + 1] = text.charCodeAt(i)
  return new Uint8Array(units.buffer)
}
const number = (value: number): Bytes => new Uint8Array([24, 16, 8, 0].map((shift) => (value >>> shift) & 255))
const WIDE = new Uint8Array([1])
const END = new Uint8Array([0])

const frame = (id: string, ...content: Bytes[]) => {
  const body = joined(content)
  return joined([latin(id), number(body.length), new Uint8Array(2), body])
}
const textFrame = (id: string, text: string) => frame(id, WIDE, wide(text))

function picture(address: string): Bytes[] {
  const [, type, data] = /^data:(image\/[a-z]+);base64,(.+)$/u.exec(address) ?? []
  return type && data ? [frame('APIC', END, latin(type), END, new Uint8Array([3]), END, latin(atob(data)))] : []
}
const NOWHERE = number(0xffffffff)
function table(chapters: readonly Chapter[]): Bytes[] {
  if (!chapters.length) return []
  const names = chapters.map((_, i) => joined([latin(`chapter${i + 1}`), END]))
  const entries = chapters.map(({ title, from, to }, i) => frame('CHAP', names[i]!, number(Math.round(from * 1000)), number(Math.round(to * 1000)), NOWHERE, NOWHERE, textFrame('TIT2', title)))
  return [frame('CTOC', latin('toc'), END, new Uint8Array([3, chapters.length]), ...names), ...entries]
}

/** The start of an MP3 file with its name, picture and chapters, as ID3v2.3. */
export function id3({ title, author, cover, chapters, text }: Tags): Blob {
  const frames = joined([
    textFrame('TIT2', title),
    ...(author ? [textFrame('TPE1', author)] : []),
    ...(cover ? picture(cover) : []),
    ...table(chapters.slice(0, 255)),
    ...(text ? [frame('USLT', WIDE, latin('fas'), wide(''), new Uint8Array(2), wide(text))] : []),
  ])
  const size = new Uint8Array([21, 14, 7, 0].map((shift) => (frames.length >>> shift) & 127))
  return new Blob([latin('ID3'), new Uint8Array([3, 0, 0]), size, frames])
}
