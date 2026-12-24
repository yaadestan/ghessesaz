const SIZE = 1200
const NIGHT = '#290a29'

/** Lines that fit, broken between words. */
function broken(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/u)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word
    if (lines.length && pen.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** A cover in the colours of the program: the night, the moon, the hills and the name of the story. */
export async function drawnCover(title: string, author: string): Promise<string> {
  await Promise.all([document.fonts.load("100px 'Lalezar'", title), document.fonts.load("50px 'Vazirmatn'", author || 'ا')])
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  const pen = canvas.getContext('2d')!
  const sky = pen.createLinearGradient(0, 0, 0, SIZE)
  sky.addColorStop(0, NIGHT)
  sky.addColorStop(1, '#b3205f')
  pen.fillStyle = sky
  pen.fillRect(0, 0, SIZE, SIZE)
  const circle = (x: number, y: number, radius: number, colour: string) => {
    pen.fillStyle = colour
    pen.beginPath()
    pen.arc(x, y, radius, 0, 2 * Math.PI)
    pen.fill()
  }
  // The same name always has the same stars.
  let seed = [...title].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 2147483647, 7)
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 70; i++) circle(chance() * SIZE, chance() * SIZE * 0.6, 1.5 + chance() * 3.5, '#ffe3a6')
  circle(930, 240, 130, '#ffc629')
  const hill = (colour: string, points: readonly number[]) => {
    pen.fillStyle = colour
    pen.beginPath()
    pen.moveTo(0, SIZE)
    pen.lineTo(0, points[0]!)
    for (let i = 1; i < points.length - 1; i++) {
      const x = (i / (points.length - 1)) * SIZE
      pen.quadraticCurveTo(x, points[i]!, x + SIZE / (points.length - 1) / 2, (points[i]! + points[i + 1]!) / 2)
    }
    pen.lineTo(SIZE, points.at(-1)!)
    pen.lineTo(SIZE, SIZE)
    pen.fill()
  }
  hill('#00626b', [900, 780, 940, 820, 900])
  hill('#0b4a3e', [1000, 1040, 900, 1030, 960])
  pen.direction = 'rtl'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  let size = 210
  let lines: string[]
  do {
    size -= 10
    pen.font = `${size}px 'Lalezar'`
    lines = broken(pen, title, SIZE * 0.84)
  } while (size > 60 && (lines.length > 3 || lines.some((line) => pen.measureText(line).width > SIZE * 0.88)))
  pen.fillStyle = '#fff6ee'
  pen.shadowColor = NIGHT
  pen.shadowBlur = 24
  lines.forEach((line, i) => pen.fillText(line, SIZE / 2, SIZE * 0.52 + (i - (lines.length - 1) / 2) * size * 1.15))
  if (author) {
    pen.font = "600 52px 'Vazirmatn'"
    pen.fillText(author, SIZE / 2, SIZE * 0.9, SIZE * 0.84)
  }
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** The user's picture as a square that is not too heavy for a file that is sent to friends. */
export async function pictureCover(file: Blob): Promise<string> {
  const picture = await createImageBitmap(file)
  const side = Math.min(picture.width, picture.height)
  const size = Math.min(SIZE, side)
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
  canvas.getContext('2d')!.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.85)
}
