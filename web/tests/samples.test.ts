import { describe, expect, it } from 'vitest'
import { stockCast } from '@/domain/casting/stockVoices'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { DEFAULT_WISHES, PROMPT_EXAMPLE, scriptPrompt } from '@/domain/story/scriptPrompt'
import { charactersOf, isSpeech, NARRATOR } from '@/domain/story/story'
import { LEXICON, misreadWords } from '@/domain/text/lexicon'
import { SAMPLES } from '@/ui/samples'

const read = (source: string) => {
  let id = 0
  return parseScript(source, () => String(id++))
}

describe.each(SAMPLES)('the sample story $id', ({ source, characters }) => {
  const entries = read(source)
  const lines = entries.filter(isSpeech)

  it('is understood without a guess', () => {
    expect(charactersOf(entries).toSorted()).toEqual([NARRATOR, ...characters].toSorted())
    expect(lines.filter((line) => !line.certain)).toEqual([])
  })
  it('has only words that the model can say, without marks, digits or Latin letters', () => {
    for (const { text } of lines) {
      expect(misreadWords(text)).toEqual([])
      expect(text).not.toMatch(/[\u064B-\u0652A-Za-z0-9۰-۹]/u)
      expect(text.length).toBeLessThan(170)
    }
  })
  it('gives every character its own ready voice', () => {
    const cast = stockCast(charactersOf(entries))
    expect(new Set(cast.values()).size).toBe(cast.size)
  })
})

describe('the prompt for chat assistants', () => {
  it('has an example that the program reads as meant', () => {
    expect(read(PROMPT_EXAMPLE).map((e) => (isSpeech(e) ? [e.speaker, e.mood] : e.kind))).toEqual([
      [NARRATOR, 'neutral'], ['گرگ', 'angry'], ['پیرزن', 'afraid'], 'pause', 'cue', ['گرگ', 'neutral'],
    ])
  })
  it('names every mood and every word to avoid, and carries the story', () => {
    const prompt = scriptPrompt('  قصهٔ من  ', DEFAULT_WISHES)
    for (const mood of MOOD_IDS) expect(prompt).toContain(MOODS[mood])
    for (const { word } of LEXICON) expect(prompt).toContain(word)
    expect(prompt).toContain('<story>\nقصهٔ من\n</story>')
  })
  it('follows the wishes for a narrator and an intro', () => {
    const prompt = (wishes: object) => scriptPrompt('قصه', { ...DEFAULT_WISHES, ...wishes })
    expect(prompt({})).toContain('without greeting')
    expect(prompt({ narration: 'never' })).toContain('Do not use a narrator')
    expect(prompt({ intro: 'auto' })).toContain('add an intro')
    expect(prompt({ intro: 'custom', introWish: 'سلام به بچه‌های کلاس اول' })).toContain('سلام به بچه‌های کلاس اول')
    expect(prompt({ intro: 'custom', introWish: ' ' })).toContain('without greeting')
  })
  it('gets answers that are read even with a code fence and bold names', () => {
    const entries = read('```text\n# عنوان\n**گرگ (عصبانی):** وایسا!\n```')
    expect(entries).toMatchObject([{ speaker: 'گرگ', mood: 'angry', text: 'وایسا!' }])
  })
})
