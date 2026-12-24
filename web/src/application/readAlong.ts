import type { Chapter } from '@/domain/production/chapters'
import type { saidLines } from '@/domain/production/lines'

export interface ReadAlong {
  title: string
  author?: string
  /** Data addresses, so that one file is enough. */
  cover?: string
  sound: string
  lines: ReturnType<typeof saidLines>
  chapters: readonly Chapter[]
}

const escaped = (text: string) => text.replace(/[&<>"]/gu, (sign) => `&#${sign.charCodeAt(0)};`)
const time = (seconds: number) => seconds.toFixed(2)

/** The story as one page that needs neither this program nor the internet: its sound, and its text that goes along. */
export function readAlongPage({ title, author, cover, sound, lines, chapters }: ReadAlong): string {
  const parts = lines.map((line, i) => {
    const chapter = chapters.find(({ from }) => from <= line.from && from > (lines[i - 1]?.from ?? -1))
    const name = line.speaker === lines[i - 1]?.speaker ? '' : `<b>${escaped(line.speaker)}</b> `
    return `${chapter ? `<h2>${escaped(chapter.title)}</h2>` : ''}<p><button data-from="${time(line.from)}" data-to="${time(line.to)}">${name}${escaped(line.text)}</button></p>`
  })
  return `<!doctype html>
<html lang="fa" dir="rtl">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
<style>
:root { color-scheme: light dark; --text: light-dark(#3b0f3a, #fff6ee); --ground: light-dark(#eff5f4, #290a29); --now: light-dark(#ffe3a6, #5c2b3c); }
* { box-sizing: border-box; margin: 0; }
body { max-width: 44rem; margin: auto; padding: 1.5rem 1rem 8rem; background: var(--ground); color: var(--text); font: 1.35rem/2.1 Vazirmatn, Tahoma, sans-serif; }
header { text-align: center; }
img { width: min(18rem, 70vw); border-radius: 1rem; }
h1 { font-size: 2rem; }
h2 { margin-top: 2rem; font-size: 1.5rem; }
button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; }
p button { width: 100%; padding: .2rem .8rem; border-radius: .6rem; text-align: right; white-space: pre-wrap; }
p button.now { background: var(--now); }
button:focus-visible { outline: 3px solid #ff7a1a; }
footer { position: fixed; inset: auto 0 0; display: flex; gap: .75rem; align-items: center; justify-content: center; padding: .75rem 1rem; background: var(--ground); border-top: 1px solid #8886; }
audio { flex: 1; max-width: 36rem; }
footer button { padding: .3rem .8rem; border-radius: .6rem; background: var(--now); font-size: 1rem; }
</style>
<header>${cover ? `<img src="${escaped(cover)}" alt="">` : ''}<h1>${escaped(title)}</h1>${author ? `<div>${escaped(author)}</div>` : ''}</header>
<main>
${parts.join('\n')}
</main>
<footer><audio controls src="${sound}"></audio><button id="speed" aria-label="سرعت">۱×</button></footer>
<script>
const audio = document.querySelector('audio')
const lines = [...document.querySelectorAll('[data-from]')]
let now
function follow() {
  const at = audio.currentTime + .05
  const next = lines.findLast((line) => line.dataset.from <= at)
  // Lines that are said over each other are lit together.
  for (const line of lines) line.classList.toggle('now', line === next || (line.dataset.from <= at && line.dataset.to > at))
  if (next === now) return
  now = next
  if (!audio.paused) now?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
setInterval(follow, 100)
for (const line of lines) line.onclick = () => { audio.currentTime = line.dataset.from; audio.play() }
const speeds = [1, .8, 1.25, 1.5]
speed.onclick = () => {
  audio.playbackRate = speeds[(speeds.indexOf(audio.playbackRate) + 1) % speeds.length]
  speed.textContent = audio.playbackRate.toLocaleString('fa') + '×'
}
</script>
</html>
`
}
