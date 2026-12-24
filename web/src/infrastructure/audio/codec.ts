import { Mp3Encoder } from '@breezystack/lamejs'
import { RATE, type Samples } from '@/domain/audio/signal'

// Plain loops: `Int16Array.from` with a function is a hundred times slower.
export function toInt16(sound: Samples): Int16Array<ArrayBuffer> {
  const result = new Int16Array(sound.length)
  for (let i = 0; i < sound.length; i++) result[i] = Math.round(Math.max(-1, Math.min(1, sound[i]!)) * 32767)
  return result
}
export function fromInt16(sound: Int16Array): Samples {
  const result = new Float32Array(sound.length)
  for (let i = 0; i < sound.length; i++) result[i] = sound[i]! / 32767
  return result
}

/** Any file the browser can play, as 24 kHz mono. */
export async function decode(file: ArrayBuffer): Promise<Samples> {
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file)
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  return new Float32Array(audio.length).map((_, i) => channels.reduce((sum, channel) => sum + channel[i]!, 0) / channels.length)
}

export function wav(sound: Samples): Blob {
  const data = toInt16(sound)
  const header = new DataView(new ArrayBuffer(44))
  const word = (at: number, text: string) => [...text].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF')
  header.setUint32(4, 36 + data.byteLength, true)
  word(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, RATE, true)
  header.setUint32(28, RATE * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  word(36, 'data')
  header.setUint32(40, data.byteLength, true)
  return new Blob([header, data], { type: 'audio/wav' })
}

export function mp3(sound: Samples, onShare: (share: number) => void = () => {}, kilobits = 96): Blob {
  const encoder = new Mp3Encoder(1, RATE, kilobits)
  const data = toInt16(sound)
  const parts: BlobPart[] = []
  const size = 1152 * 20
  for (let i = 0; i < data.length; i += size) {
    parts.push(new Uint8Array(encoder.encodeBuffer(data.subarray(i, i + size))))
    onShare(i / data.length)
  }
  parts.push(new Uint8Array(encoder.flush()))
  return new Blob(parts, { type: 'audio/mpeg' })
}
