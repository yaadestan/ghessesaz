import type { MetadataTags } from 'mediabunny'
import { resampled } from '@/domain/audio/resample'
import { RATE, type Samples } from '@/domain/audio/signal'
import { withChapters } from './mp4Chapters'
import type { Tags } from './tags'

/** AAC of browsers wants 44.1 or 48 kHz. */
const SOUND = 48_000
const PIECE = SOUND // samples that are encoded at a time, so that a long book is not held twice
const BITS = 128_000 // a second; plenty for voices and their music, and half the file of the highest

/** Whether this browser can write the sound of an audiobook. */
export async function canMakeAudiobook(): Promise<boolean> {
  const { canEncodeAudio } = await import('mediabunny')
  return canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: SOUND })
}

function picture(address: string): NonNullable<MetadataTags['images']> {
  const [, type, data] = /^data:(image\/[a-z]+);base64,(.+)$/u.exec(address) ?? []
  return type && data ? [{ data: Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)), mimeType: type, kind: 'coverFront' }] : []
}

/** What a player shows about the book; `stik` 2 says that it is one. */
export const bookTags = ({ title, author, cover, text }: Tags): MetadataTags => ({
  title,
  album: title,
  genre: 'Audiobook',
  ...(author && { artist: author, albumArtist: author }),
  ...(cover && { images: picture(cover) }),
  ...(text && { lyrics: text }),
  raw: { stik: new Uint8Array([2]) },
})

/** The story as an audiobook file: AAC with its name, picture and chapters. */
export async function m4b(sound: Samples, tags: Tags, onShare: (share: number) => void = () => {}): Promise<Blob> {
  const { AudioSample, AudioSampleSource, BufferTarget, Mp4OutputFormat, Output, Quality } = await import('mediabunny')
  if (!(await canMakeAudiobook())) throw new Error('این مرورگر کتاب صوتی (M4B) نمی‌سازد. با Chrome یا Edge امتحان کن.')
  // The list of the sound's places comes last, where chapters can be added to it.
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new BufferTarget() })
  const source = new AudioSampleSource({ codec: 'aac', quality: new Quality({ bitrate: BITS }) })
  output.addAudioTrack(source)
  output.setMetadataTags(bookTags(tags))
  await output.start()
  const length = Math.floor((sound.length * SOUND) / RATE)
  for (let from = 0; from < length; from += PIECE) {
    const data = resampled(sound, RATE / SOUND, from, Math.min(length, from + PIECE))
    const piece = new AudioSample({ data, format: 'f32', numberOfChannels: 1, sampleRate: SOUND, timestamp: from / SOUND })
    await source.add(piece)
    piece.close()
    onShare(from / length)
  }
  await output.finalize()
  return new Blob([withChapters(new Uint8Array(output.target.buffer!), tags.chapters)], { type: 'audio/mp4' })
}
