/** Something said, and when, in seconds. */
export interface Caption {
  speaker: string
  text: string
  from: number
  to: number
}

const LONGEST = 64 // letters that are read at one look

/** Long lines in pieces that fit on a screen, broken after a mark where there is one; each piece gets its share of the time. */
export function captionsOf(lines: readonly Caption[]): Caption[] {
  const captions = lines.flatMap(({ speaker, text, from, to }) => {
    const pieces: string[] = []
    for (const word of text.split(/\s+/u).filter(Boolean)) {
      const last = pieces.at(-1)
      const full = last === undefined || last.length + word.length >= LONGEST || (last.length > LONGEST / 2 && /[.!?؟…،؛:»]$/u.test(last))
      if (full) pieces.push(word)
      else pieces[pieces.length - 1] = `${last} ${word}`
    }
    const letters = pieces.reduce((sum, piece) => sum + piece.length, 0)
    let at = from
    return pieces.map((piece) => {
      const start = at
      at += ((to - from) * piece.length) / letters
      return { speaker, text: piece, from: start, to: at }
    })
  })
  // Lines that are said over each other give pieces in turn.
  return captions.sort((a, b) => a.from - b.from)
}
