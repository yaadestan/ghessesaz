import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BufferTarget, EncodedAudioPacketSource, EncodedPacket, Mp4OutputFormat, Output } from 'mediabunny'
import { describe, expect, it } from 'vitest'
import { bookTags } from '@/infrastructure/audio/m4b'
import { boxesOf, withChapters } from '@/infrastructure/audio/mp4Chapters'

const FRAME = 1024 / 48_000
const chapters = [{ title: 'آغاز', from: 0, to: 1 }, { title: 'گرگ', from: 1, to: 2.5 }, { title: 'پایان', from: 2.5, to: 141 * FRAME }]
const tags = { title: 'کدو قلقله‌زن', author: 'سجاد', cover: 'data:image/jpeg;base64,/9j/2Q==', chapters }

/** A file as the program writes it, but with frames that were not made by an encoder. */
async function file() {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new BufferTarget() })
  const source = new EncodedAudioPacketSource('aac')
  output.addAudioTrack(source)
  output.setMetadataTags(bookTags(tags))
  await output.start()
  const meta = { decoderConfig: { codec: 'mp4a.40.2', sampleRate: 48_000, numberOfChannels: 1, description: new Uint8Array([0x11, 0x88]) } }
  for (let i = 0; i < 141; i++) await source.add(new EncodedPacket(new Uint8Array([0, 0xc8, 0, 0x80, 0x23, 0x80]), 'key', i * FRAME, FRAME), meta)
  await output.finalize()
  return new Uint8Array(output.target.buffer!)
}
const inside = (bytes: Uint8Array<ArrayBuffer>, path: string) => path.split('/').reduce((found, type) => boxesOf(found).find((box) => box.type === type)!.body, bytes)
const installed = (command: string) => {
  try {
    execFileSync(command, ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

describe('an audiobook file', () => {
  it('has its chapters as a text track that the sound refers to, and as a list', async () => {
    const plain = await file()
    const book = withChapters(plain, chapters)
    const moov = boxesOf(plain).at(-1)!
    expect(new TextDecoder('latin1').decode(book.slice(8, 12))).toBe('M4B ')
    // Nothing of the sound has moved.
    const before = plain.length - moov.whole.length
    expect(book.slice(12, before)).toEqual(plain.slice(12, before))
    const [audio, text] = boxesOf(inside(book, 'moov')).filter(({ type }) => type === 'trak')
    expect(new DataView(inside(audio!.body, 'tref/chap').slice().buffer).getUint32(0)).toBe(2)
    expect(new TextDecoder('latin1').decode(inside(text!.body, 'mdia/hdlr').slice(8, 12))).toBe('text')

    const list = inside(book, 'moov/udta/chpl')
    const view = new DataView(list.slice().buffer)
    let at = 9
    const found = Array.from({ length: view.getUint8(8) }, () => {
      const from = Number(view.getBigUint64(at)) / 1e7
      const size = view.getUint8(at + 8)
      const title = new TextDecoder().decode(list.slice(at + 9, at + 9 + size))
      at += 9 + size
      return { from, title }
    })
    expect(found).toEqual(chapters.map(({ from, title }) => ({ from, title })))
    expect(new TextDecoder().decode(inside(book, 'moov/udta'))).toContain('کدو قلقله‌زن')
  })

  it('without chapters is only marked as a book', async () => {
    const plain = await file()
    const book = withChapters(plain, [])
    expect(book.length).toBe(plain.length)
    expect(boxesOf(inside(book, 'moov/udta')).some(({ type }) => type === 'chpl')).toBe(false)
  })

  it.runIf(installed('ffprobe'))('is read by ffprobe with its chapters, name and picture', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'ghessesaz-'))
    try {
      const path = join(folder, 'book.m4b')
      writeFileSync(path, withChapters(await file(), chapters))
      const read = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_chapters', '-show_format', '-show_streams', path], { encoding: 'utf-8' }))
      expect(read.chapters.map(({ tags }: { tags: { title: string } }) => tags.title)).toEqual(chapters.map(({ title }) => title))
      expect(read.chapters.map(({ start_time }: { start_time: string }) => Number(start_time))).toEqual([0, 1, 2.5])
      expect(read.format.tags).toMatchObject({ title: tags.title, artist: 'سجاد', genre: 'Audiobook' })
      expect(read.streams.some(({ disposition }: { disposition: { attached_pic: number } }) => disposition.attached_pic)).toBe(true)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
