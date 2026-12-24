import { describe, expect, it } from 'vitest'
import { subjectOf } from '@/domain/story/attribution'
import { moodFromDirection } from '@/domain/story/mood'
import { parseScript } from '@/domain/story/scriptParser'
import { charactersOf, isSpeech, renameCharacter } from '@/domain/story/story'

const parse = (text: string) => {
  let id = 0
  return parseScript(text, () => String(++id))
}
const spoken = (text: string) => parse(text).filter(isSpeech).map(({ speaker, mood, text: words }) => [speaker, mood, words])

describe('a script', () => {
  it('has names, moods, pauses, sounds and comments', () => {
    const entries = parse('# آغاز\nراوی: یکی بود.\n~ 1.5\n* در | 3\nپیرزن (ترسیده): کمک!\n')
    expect(entries.map((e) => (isSpeech(e) ? `${e.speaker}/${e.mood}/${e.text}` : e.kind === 'pause' ? e.seconds : `${e.label}/${e.seconds}`))).toEqual([
      'راوی/neutral/یکی بود.',
      1.5,
      'در/3',
      'پیرزن/afraid/کمک!',
    ])
  })

  it('takes the mood of English tags and leaves the tags out', () => {
    expect(spoken('گرگ: [growling, menacing] وایسا! [chuckles] کجا؟')).toEqual([['گرگ', 'angry', 'وایسا! کجا؟']])
  })

  it('turns a pause tag into a pause', () => {
    expect(parse('راوی: خب. [pause:0.6] آفرین!').map((e) => e.kind)).toEqual(['speech', 'pause', 'speech'])
  })
})

describe('prose', () => {
  it('finds who speaks, and how, before the quote', () => {
    expect(spoken('گرگ با عصبانیت گفت: «وایسا ببینم!» پیرزن با ترس جواب داد: «وای آقا گرگه!»')).toEqual([
      ['راوی', 'neutral', 'گرگ با عصبانیت گفت:'],
      ['گرگ', 'angry', 'وایسا ببینم!'],
      ['راوی', 'neutral', 'پیرزن با ترس جواب داد:'],
      ['پیرزن', 'afraid', 'وای آقا گرگه!'],
    ])
  })

  it('finds who speaks after the quote', () => {
    expect(spoken('«سلام!» روباه پرسید.')[0]).toEqual(['روباه', 'neutral', 'سلام!'])
  })

  it('works without quotation marks', () => {
    expect(spoken('پیرزن به گرگ گفت: بذار برم.')).toEqual([
      ['راوی', 'neutral', 'پیرزن به گرگ گفت:'],
      ['پیرزن', 'neutral', 'بذار برم.'],
    ])
  })

  it('guesses the other speaker of a dialogue and says that it is a guess', () => {
    const lines = parse('گرگ گفت: «سلام.»\nپیرزن گفت: «علیک سلام.»\n«کجا می‌ری؟»').filter(isSpeech)
    expect(lines.at(-1)).toMatchObject({ speaker: 'گرگ', certain: false })
    expect(lines[1]).toMatchObject({ speaker: 'گرگ', certain: true })
  })

  it('keeps a quoted title in the narration', () => {
    expect(spoken('اسم این قصه «کدوی قلقله‌زن» است.')).toEqual([['راوی', 'neutral', 'اسم این قصه «کدوی قلقله‌زن» است.']])
  })

  it('knows a character by its colloquial name', () => {
    expect(charactersOf(parse('گرگ گفت: «سلام.»\nگرگه گفت: «خداحافظ.»'))).toEqual(['راوی', 'گرگ'])
  })

  it.each([
    ['بعد پیرزن با ترس گفت', 'پیرزن'],
    ['و خانم پلنگ به پیرزن گفت', 'پلنگ'],
    ['و با خنده گفت', undefined],
    ['او گفت', undefined],
    ['کلاغ پنیر رو گذاشت زیر پاش و گفت', 'کلاغ'],
    ['در رو باز کرد و گفت', undefined],
  ])('reads the subject of «%s»', (clause, subject) => expect(subjectOf(clause)).toBe(subject))
})

it('an exact mood name wins over words inside it', () => {
  expect(moodFromDirection('آرام و زمزمه')).toBe('soft')
  expect(moodFromDirection('عصبانی')).toBe('angry')
  expect(moodFromDirection('نمی‌دونم')).toBeUndefined()
})

it('renaming a character settles its guesses', () => {
  const entries = renameCharacter(parse('«کی اونجاست؟»'), 'راوی', 'پیرزن')
  expect(entries[0]).toMatchObject({ speaker: 'پیرزن', certain: true })
})
