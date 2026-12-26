import { describe, expect, it } from 'vitest'
import { stockCast } from '@/domain/casting/stockVoices'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { DEFAULT_WISHES, partsOf, PRESETS, type PromptWishes } from '@/domain/story/promptWishes'
import { PROMPT_EXAMPLES, scriptPrompt } from '@/domain/story/scriptPrompt'
import { briefFor } from '@/domain/casting/voiceBrief'
import { parseNotes } from '@/domain/story/notes'
import { correctionPrompt, reviewScript } from '@/domain/story/scriptReview'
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
  it.each(['pokka', 'elevenlabs'] as const)('has an example for %s that the program reads as meant', (performer) => {
    expect(read(PROMPT_EXAMPLES[performer]).map((e) => (isSpeech(e) ? e.speaker : e.kind))).toEqual([
      NARRATOR, 'pause', NARRATOR, 'pause', 'ambience', NARRATOR, 'cue', 'گرگ', 'پیرزن', 'گرگ', 'ambience', 'pause', NARRATOR,
    ])
    expect(reviewScript(PROMPT_EXAMPLES[performer], { ...DEFAULT_WISHES, performer })).toEqual([])
  })
  it('names every mood and every word to avoid, and carries the story', () => {
    const prompt = scriptPrompt('  قصهٔ من  ', DEFAULT_WISHES)
    for (const mood of MOOD_IDS) expect(prompt).toContain(MOODS[mood])
    for (const { word } of LEXICON) expect(prompt).toContain(word)
    expect(prompt).toContain('<story>\nقصهٔ من\n</story>')
  })
  it('follows the wishes', () => {
    const prompt = (wishes: Partial<PromptWishes>) => scriptPrompt('قصه', { ...DEFAULT_WISHES, ...wishes })
    expect(prompt({})).toMatch(/1\. INTRO[^]*2\. STORY[^]*3\. ENDING/)
    expect(prompt({ intro: 'none', outro: 'none' })).toMatch(/NO INTRO[^]*NO CLOSING PART/)
    expect(prompt({ intro: 'custom', introWish: 'سلام به بچه‌های کلاس اول' })).toContain('سلام به بچه‌های کلاس اول')
    expect(prompt({ intro: 'custom', introWish: ' ' })).toContain('NO INTRO')
    expect(prompt({ narration: 'never', intro: 'none', outro: 'none' })).not.toContain('speaks only in')
    expect(prompt({ minutes: 5 })).toMatch(/about 5 minutes[^]*585 to 715/)
    expect(prompt({ sounds: 'none' })).not.toMatch(/^[*&] /m)
    expect(prompt({ tone: 'custom', toneWish: 'طنز' })).toContain('Tone: طنز')
    expect(prompt({ asks: 'few' })).toContain('تو بودی چیکار می‌کردی؟')
  })
  it('speaks of children only to children, and keeps the limits of the audience', () => {
    const adult = scriptPrompt('قصه', { ...DEFAULT_WISHES, age: 'adult' })
    expect(adult).not.toMatch(/for children|بچه‌ها، می‌دونین|the child/)
    expect(adult).toContain('nothing sexually explicit')
  })
  it('has a plan for every way to start and to end, and no gaps', () => {
    for (const intro of ['hook', 'classic', 'radio', 'chat', 'riddle', 'scene'] as const)
      for (const outro of ['recap', 'short', 'questions', 'activity', 'sleep', 'next', 'credits'] as const)
        expect(scriptPrompt('قصه', { ...DEFAULT_WISHES, intro, outro, show: 'رادیو قصه' })).not.toMatch(/undefined|\[object|=>/)
    for (const { wishes } of PRESETS) expect(scriptPrompt('قصه', { ...DEFAULT_WISHES, ...wishes })).not.toMatch(/undefined|NaN/)
  })
  it('has a long script written in parts', () => {
    expect(partsOf({ ...DEFAULT_WISHES, minutes: 10 })).toBe(1)
    expect(scriptPrompt('قصه', { ...DEFAULT_WISHES, minutes: 45 })).toMatch(/in 6 parts of about 1000 spoken words[^]*«ادامه»/)
  })
  it('passes on what the user asks for', () => {
    const prompt = scriptPrompt('قصه', { ...DEFAULT_WISHES, message: 'دوستی', include: 'یک گربه', avoid: 'مرگ' })
    expect(prompt).toMatch(/OWN REQUESTS[^]*دوستی[^]*یک گربه[^]*مرگ/)
    expect(scriptPrompt('قصه', DEFAULT_WISHES)).not.toContain('OWN REQUESTS')
  })
  it('asks for acting tags only when ElevenLabs performs', () => {
    const acted = scriptPrompt('قصه', { ...DEFAULT_WISHES, performer: 'elevenlabs' })
    expect(acted).toContain('ACTING TAGS')
    expect(acted).not.toContain('no square brackets')
    expect(scriptPrompt('قصه', DEFAULT_WISHES)).not.toMatch(/ACTING TAGS|\[laughs\]/)
  })
  it('gets answers that are read even with a code fence and bold names', () => {
    const entries = read('```text\n# عنوان\n**گرگ (عصبانی):** وایسا!\n```')
    expect(entries).toMatchObject([{ speaker: 'گرگ', mood: 'angry', text: 'وایسا!' }])
  })
})

describe('the notes of a script', () => {
  it.each(['pokka', 'elevenlabs'] as const)('are read from the example for %s', (performer) => {
    const notes = parseNotes(PROMPT_EXAMPLES[performer], ['راوی', 'گرگ', 'پیرزن'])
    expect(Object.keys(notes.voices)).toEqual(['راوی', 'گرگ', 'پیرزن'])
    expect(notes.voices['گرگ']!.lines.angry).toMatch(/^\[furious\]/)
    expect([notes.music.intro?.seconds, notes.music.music?.name, notes.music.outro?.prompt]).toEqual([12, 'راه جنگل', expect.stringContaining('no vocals')])
  })
  it('come before the guesses of the program', () => {
    const { voices } = parseNotes('@ گرگ | Deep voice.\n@ گرگ (عصبانی) | کی اون‌جاست؟', ['گرگ'])
    const brief = briefFor('گرگ', 'angry', voices['گرگ'])
    expect(brief.description).toMatch(/^Native Persian .*speech\. Deep voice\. Studio-quality/)
    expect(brief.script).toBe('[furious] [shouting] کی اون‌جاست؟')
    expect(briefFor('گرگ', 'sad', voices['گرگ']).script).toBe(briefFor('گرگ', 'sad').script)
  })
  it('are asked for only when they are wanted', () => {
    const prompt = scriptPrompt('قصه', { ...DEFAULT_WISHES, music: false, voices: false })
    expect(prompt).not.toMatch(/^- [@%]|^[@%] |VOICES|MUSIC/m)
    expect(scriptPrompt('قصه', { ...DEFAULT_WISHES, minutes: 45 })).toContain('only at the end of part 6')
  })
})

describe('the review of an answer', () => {
  const flaws = (script: string, wishes: Partial<PromptWishes> = {}) =>
    reviewScript(script, { ...DEFAULT_WISHES, intro: 'none', outro: 'none', music: false, voices: false, ...wishes }).map(({ request }) => request.split(/[.:;]/)[0])

  it('finds nothing in a good script', () => expect(flaws('```\n# نام\nگرگ (عصبانی): وایسا!\n~ 1\n* در | 2 | door closes\n&\n```')).toEqual([]))
  it('misses the notes that were asked for', () => {
    const wanted = { music: true, voices: true }
    expect(flaws('گرگ (عصبانی): وایسا!', wanted)).toEqual(['These speakers have no "@ name | description" line at the end', 'These have no "@ name (mood) | sample text" line at the end', 'The music is missing'])
    expect(flaws('گرگ: سلام.\n@ گرگ | deep voice\n@ گرگ (معمولی) | به به، چه بویی!\n% پایان | خداحافظ | 12 | calm santur', wanted)).toEqual([])
    expect(flaws('گرگ: سلام.\n@ گرگ (گرسنه) | به به\n% وسط | نام | 3 | x')).toEqual(['These lines have none of the allowed forms'])
  })
  it('refuses an answer that is no script', () => expect(flaws('حتماً! این هم قصه.')).toEqual(['The answer is not in the script format']))
  it('finds what the program would misunderstand', () => {
    expect(flaws('این هم نمایش‌نامه\nصحنهٔ اول\nگرگ (گرسنه): بیا.\nپیرزن (ترسیده): وای! OK\nگرگ: [laughs آهای')).toEqual([
      'These lines have none of the allowed forms',
      'The mood in these lines is not one of معمولی، خوشحال، هیجان‌زده، غمگین، ترسیده، عصبانی، آرام و زمزمه',
      'Afraid and sad lines must use «…» and no «!»',
      'These lines have Latin letters outside tags and IPA',
      'A tag in these lines has an unmatched bracket',
      'The voice cannot pronounce these words',
    ])
  })
  it('compares with the wishes', () => {
    expect(flaws('گرگ: بیا.\n* در', { intro: 'hook', outro: 'recap', minutes: 2, performer: 'elevenlabs' })).toEqual([
      'There are no acting tags', 'The intro by راوی is missing', 'The closing part by راوی is missing',
      'These sounds have no English description after the second |', 'It has 1 spoken words but should have about 260',
    ])
  })
  it('asks the assistant to correct itself', () => expect(correctionPrompt([{ text: '', request: 'Fix this' }])).toContain('- Fix this\n'))
})
