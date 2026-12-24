import type { Caption } from '@/domain/production/captions'

/** The shape of a picture, in pixels. */
export const SHAPES = { tall: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] } as const
export type Shape = keyof typeof SHAPES

export interface Film {
  shape: Shape
  title: string
  /** A picture as a data address. */
  cover: string
  /** The finished sound, as a file. */
  sound: Blob
  captions: readonly Caption[]
  colourOf(speaker: string): string
}

const FRAMES = 12 // a second; only the line of the time moves
const SOUND = 48_000

function wrapped(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = ['']
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim()
    if (pen.measureText(longer).width <= width || !lines.at(-1)) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** Everything that stays the same behind the words. */
async function scenery({ shape, cover, title }: Film): Promise<HTMLCanvasElement> {
  const [width, height] = SHAPES[shape]
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d')!
  const picture = await createImageBitmap(await (await fetch(cover)).blob())
  const large = Math.max(width, height) * 1.15
  pen.filter = 'blur(90px) brightness(0.55)'
  pen.drawImage(picture, (width - large) / 2, (height - large) / 2, large, large)
  pen.filter = 'none'
  const side = shape === 'wide' ? 620 : shape === 'tall' ? 760 : 470
  const [x, y] = shape === 'wide' ? [width - side - 130, (height - side) / 2 - 20] : [(width - side) / 2, shape === 'tall' ? 280 : 90]
  pen.save()
  pen.beginPath()
  pen.roundRect(x, y, side, side, 48)
  pen.clip()
  pen.drawImage(picture, x, y, side, side)
  pen.restore()
  pen.direction = 'rtl'
  pen.textAlign = 'center'
  pen.fillStyle = '#ffffffcc'
  pen.font = "600 40px 'Vazirmatn'"
  if (shape !== 'square') pen.fillText(title, x + side / 2, y + side + 66, side) // no room between the picture and the words
  return canvas
}

/** `place` is -1 or 1 when two speak at once: the earlier one above, the other below. */
function drawWords(pen: CanvasRenderingContext2D, { shape, colourOf }: Film, caption: Caption, place = 0) {
  const [width, height] = SHAPES[shape]
  const [middle, room, usual] = shape === 'wide' ? [570, 920, height / 2 - 20] : [width / 2, width - 130, shape === 'tall' ? 1460 : 810]
  const size = (shape === 'square' ? 58 : 68) * (place ? 0.7 : 1)
  const centre = usual + place * size * 2.3
  pen.direction = 'rtl'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.font = `800 ${size}px 'Vazirmatn'`
  const lines = wrapped(pen, caption.text, room)
  const step = size * 1.65
  const first = centre - ((lines.length - 1) * step) / 2
  pen.fillStyle = '#ffffff'
  lines.forEach((line, i) => pen.fillText(line, middle, first + i * step))
  pen.font = `800 ${size * 0.6}px 'Vazirmatn'`
  const name = pen.measureText(caption.speaker).width
  pen.fillStyle = colourOf(caption.speaker)
  pen.beginPath()
  pen.roundRect(middle - name / 2 - 26, first - step * 1.12 - 32, name + 52, 64, 32)
  pen.fill()
  pen.fillStyle = '#ffffff'
  pen.fillText(caption.speaker, middle, first - step * 1.12 + 2)
}

/** The story as a video: its cover, the words while they are said, and its sound. The browser does all of it. */
export async function storyVideo(film: Film, onShare: (share: number) => void): Promise<Blob> {
  const { AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM } = await import('mediabunny')
  const [width, height] = SHAPES[film.shape]
  const picture = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height })
  const voice = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 1, sampleRate: SOUND })
  if (!picture || !voice) throw new Error('این مرورگر ویدیو نمی‌سازد. با Chrome یا Edge امتحان کن.')

  await Promise.all(['600 40px', '800 68px'].map((font) => document.fonts.load(`${font} 'Vazirmatn'`, film.title)))
  const behind = await scenery(film)
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d', { alpha: false })!
  const sound = await new OfflineAudioContext(1, 1, SOUND).decodeAudioData(await film.sound.arrayBuffer())

  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const [pictures, sounds] = [new CanvasSource(canvas, { codec: picture, quality: QUALITY_MEDIUM }), new AudioBufferSource({ codec: voice, quality: QUALITY_HIGH })]
  output.addVideoTrack(pictures, { frameRate: FRAMES })
  output.addAudioTrack(sounds)
  await output.start()
  const heard = sounds.add(sound).then(() => sounds.close())
  const count = Math.ceil(sound.duration * FRAMES)
  let next = 0
  for (let i = 0; i < count; i++) {
    const at = i / FRAMES
    while (film.captions[next] && film.captions[next]!.to <= at) next++
    const soon = at + 0.5 / FRAMES
    const said: Caption[] = []
    for (let j = next; film.captions[j] && film.captions[j]!.from <= soon; j++) if (film.captions[j]!.to > at) said.push(film.captions[j]!)
    pen.drawImage(behind, 0, 0)
    const two = said.slice(-2)
    two.forEach((caption, j) => drawWords(pen, film, caption, two.length > 1 ? j * 2 - 1 : 0))
    pen.fillStyle = '#ffffff44'
    pen.fillRect(0, height - 14, width, 14)
    pen.fillStyle = '#ffc629'
    pen.fillRect(width * (1 - at / sound.duration), height - 14, (width * at) / sound.duration, 14)
    await pictures.add(at, 1 / FRAMES)
    if (i % FRAMES === 0) onShare(i / count)
  }
  pictures.close()
  await heard
  await output.finalize()
  return new Blob([output.target.buffer!], { type: 'video/mp4' })
}
