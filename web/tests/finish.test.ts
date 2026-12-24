import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { backingOf, chosenTakes, clipsOf, newProject, outdatedTakes, type Project } from '@/application/project'
import { readAlongPage } from '@/application/readAlong'
import { RATE, seconds, type Samples } from '@/domain/audio/signal'
import { captionsOf } from '@/domain/production/captions'
import { chaptersOf } from '@/domain/production/chapters'
import { saidLines } from '@/domain/production/lines'
import { beatsOf, segmentsOf } from '@/domain/production/segment'
import { subtitles } from '@/domain/production/subtitles'
import { assess, OWN_VOICE } from '@/domain/production/take'
import { layersOf, lengthOf, loudnessOf, mix, NO_BACKING, SCORE } from '@/domain/production/timeline'
import { parseScript } from '@/domain/story/scriptParser'
import { id3 } from '@/infrastructure/audio/tags'
import { textOf } from '@/infrastructure/storage/textFile'
import { voice } from './sounds'

let id = 0
/** Nobody has a voice; the user said every line. */
function told(script: string): Project {
  const entries = parseScript(script, () => String(++id))
  const takes = Object.fromEntries(beatsOf(entries).flatMap((beat) => ('text' in beat ? [[beat.id, [assess(beat.text, voice(2, 200), beat.text, 1, OWN_VOICE)]]] : [])))
  return { ...newProject('p'), title: 'قصه', entries, takes }
}
const music = { name: 'm', sound: voice(1, 300), gain: 0 }

it('what the user said is used, with or without a voice for the character', () => {
  const project = told('راوی: سلام.\nگرگ: وایسا.')
  expect(chosenTakes(project).size).toBe(2)
  expect(clipsOf(project)).toHaveLength(2)
})

describe('music that comes up where nobody speaks', () => {
  const project = { ...told('راوی: سلام.\n~ 6\nگرگ: وایسا.'), music }
  const layerOf = (rises: boolean) => {
    const clips = clipsOf(project)
    const backing = backingOf({ ...project, tracks: { [SCORE]: { rises } } }, clips)
    return loudnessOf(layersOf(backing, lengthOf(clips, backing))[0]!)
  }
  it('is louder in the middle of a long silence only', () => {
    expect(new Set(layerOf(false).map(({ gain }) => gain.toFixed(4))).size).toBe(2) // nothing and its usual loudness
    const levels = layerOf(true)
    const under = levels.find(({ at }) => at > 3 && at < 3.6)!
    const between = levels.find(({ at }) => at > 4 && at < 5)!
    expect(20 * Math.log10(between.gain / under.gain)).toBeCloseTo(7, 0)
    expect([levels[0]!.gain, levels.at(-1)!.gain]).toEqual([0, 0])
  })
  it('does not change how long the story is', () => {
    const clips = clipsOf(project)
    const backing = backingOf({ ...project, tracks: { [SCORE]: { rises: true } } }, clips)
    expect(mix(clips, backing).length).toBe(lengthOf(clips, backing))
  })
})

describe('chapters', () => {
  const project = told('راوی: سلام.\nگرگ: وایسا.\nراوی: رفت.')
  const clips = clipsOf(project)
  const length = lengthOf(clips) / RATE
  const chapters = chaptersOf(clips, NO_BACKING, { [clips[1]!.id]: { chapter: 'گرگ' } }, length, 'قصه')

  it('cover the whole story from their marks', () => {
    expect(chapters).toEqual([{ title: 'قصه', from: 0, to: clips[1]!.start / RATE }, { title: 'گرگ', from: clips[1]!.start / RATE, to: length }])
    expect(chaptersOf(clips, NO_BACKING, {}, length, 'قصه')).toEqual([])
  })

  it('are in the file, with its name and picture', async () => {
    const bytes = new Uint8Array(await id3({ title: 'کدو', author: 'سجاد', cover: 'data:image/jpeg;base64,AAECAw==', chapters }).arrayBuffer())
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.startsWith('ID3\x03\0\0')).toBe(true)
    expect(bytes.slice(6, 10).reduce((sum, part) => sum * 128 + part, 0)).toBe(bytes.length - 10)
    expect(['TIT2', 'TPE1', 'APIC', 'CTOC', 'chapter1', 'chapter2'].every((part) => text.includes(part))).toBe(true)
    expect(text).toContain('image/jpeg\0\x03\0\x00\x01\x02\x03')
  })

  it('and the lines are in the page that reads along, without letting the text write code', () => {
    const lines = saidLines(clips, NO_BACKING)
    const page = readAlongPage({ title: '<script>', sound: 'data:audio/mpeg;base64,', lines, chapters })
    expect(page).not.toContain('<h1><script>')
    expect(page.match(/data-from/gu)!.length).toBeGreaterThanOrEqual(3)
    expect(page).toContain('<h2>گرگ</h2>')
  })
})

it('a subtitle never has a thousand milliseconds', () => {
  const [clip] = clipsOf(told('راوی: سلام.'))
  const sound = new Float32Array(RATE * 2 - 5) as Samples
  expect(seconds(sound)).toBeGreaterThan(1.9995)
  expect(subtitles([{ ...clip!, sound }])).toContain('00:00:00,000 --> 00:00:02,000')
})

describe('files with a story', () => {
  const zipped = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))
  it('Word', () => {
    const file = zipped({ 'word/document.xml': '<w:document><w:body><w:p w:rsid="1"><w:r><w:t>یکی بود</w:t></w:r><w:r><w:t xml:space="preserve"> و&#x200C;یکی &amp; نبود</w:t></w:r></w:p><w:p><w:pPr/><w:r><w:t>گرگ: سلام</w:t></w:r></w:p></w:body></w:document>' })
    expect(textOf(file)).toEqual([{ title: '', text: 'یکی بود و\u200cیکی & نبود\nگرگ: سلام' }])
  })
  it('EPUB, in the order of the book and without its cover', () => {
    const page = (title: string) => `<html><head><title>x</title></head><body><h1>${title}</h1><p>${'یکی بود، یکی نبود. '.repeat(6)}</p></body></html>`
    const file = zipped({
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
      'OEBPS/book.opf': '<package><manifest><item id="c" href="cover.xhtml"/><item id="a" href="text/one%20a.xhtml"/><item href="text/two.xhtml" id="b"/></manifest><spine><itemref idref="c"/><itemref idref="b"/><itemref idref="a"/></spine></package>',
      'OEBPS/cover.xhtml': '<html><body><img src="x"/></body></html>',
      'OEBPS/text/one a.xhtml': page('اول'),
      'OEBPS/text/two.xhtml': page('دوم'),
    })
    expect(textOf(file).map(({ title }) => title)).toEqual(['دوم', 'اول'])
    expect(textOf(file)[0]!.text).toMatch(/^دوم\nیکی بود/u)
  })
  it('plain text, and a clear word about PDF', () => {
    expect(textOf(new TextEncoder().encode('سلام'))[0]!.text).toBe('سلام')
    expect(() => textOf(strToU8('%PDF-1.7'))).toThrow('PDF')
  })
})

it('captions are short, and together as long as the line', () => {
  const text = 'یه روز گرم، شیر زیر یه درخت بزرگ خوابیده بود. یه موش کوچولو حواسش نبود و دوید روی دماغ شیر!'
  const captions = captionsOf([{ speaker: 'راوی', text, from: 2, to: 8 }])
  expect(captions.map(({ text }) => text).join(' ')).toBe(text)
  expect(captions[0]!.text).toBe('یه روز گرم، شیر زیر یه درخت بزرگ خوابیده بود.')
  expect(captions.every(({ text }) => text.length <= 64)).toBe(true)
  expect([captions[0]!.from, captions.at(-1)!.to]).toEqual([2, expect.closeTo(8)])
})

it('an effect of a character is on all its lines and no other, and one of a single line comes first', () => {
  const project = told('راوی: سلام.\nربات: من رباتم.\nراوی: خب.\nربات: بله.')
  const lengths = () => clipsOf(project).map(({ sound }) => sound.length)
  const plain = lengths()
  project.tracks = { ربات: { effects: { echo: 0.5 } } }
  const robot = lengths()
  expect(robot.map((length, i) => length > plain[i]!)).toEqual([false, true, false, true])
  project.edits = { [clipsOf(project).at(-1)!.id]: { effects: { echo: 0, pitch: undefined } } }
  expect(lengths()).toEqual([plain[0], robot[1], plain[2], plain[3]])
})

it('the speed of a character and of one of its lines go together', () => {
  const project = told('راوی: سلام.\nربات: من رباتم.\nراوی: خب.')
  const lengths = () => clipsOf(project).map(({ sound }) => seconds(sound))
  const plain = lengths()
  project.tracks = { راوی: { speed: 0.8 } }
  project.edits = { [clipsOf(project).at(-1)!.id]: { speed: 0.9 } }
  const slow = lengths()
  expect(slow[0]! / plain[0]!).toBeCloseTo(1 / 0.8, 1)
  expect(slow[1]).toBe(plain[1])
  expect(slow[2]! / plain[2]!).toBeCloseTo(1 / 0.72, 1)
})

it('after making a line again no earlier take is left that could say it the old way', () => {
  const project = told('راوی: سلام.')
  project.samples = [{ id: 'clip', character: 'راوی', mood: 'neutral', source: 'recorded', audio: voice(3, 200) }]
  const segment = segmentsOf(project.entries)[0]!
  const take = (seed: number, voiceId = 'clip') => ({ ...project.takes[segment.id]![0]!, seed, voiceId })
  const before = [take(1), take(2), take(3, OWN_VOICE)]
  const seeds = (now: typeof before, used = before[0]) => outdatedTakes({ ...project, takes: { [segment.id]: now } }, segment, before, used).map(({ seed }) => seed)
  expect(seeds([...before, take(4), take(5)])).toEqual([1, 2])
  expect(seeds([...before, take(4)], before[2])).toEqual([1, 2, 3])
  expect(seeds(before)).toEqual([])
})
