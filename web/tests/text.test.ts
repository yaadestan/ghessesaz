import { describe, expect, it } from 'vitest'
import { misreadWords, replaceMisread } from '@/domain/text/lexicon'
import { cardinal, normalizeCharacters, similarity, spokenNumbers } from '@/domain/text/persian'

describe('Persian text', () => {
  it('writes each letter and digit in one way', () => {
    expect(normalizeCharacters('كتاب علي ۱۲ ٣')).toBe('کتاب علی 12 3')
  })

  it.each([
    [0, 'صفر'],
    [21, 'بیست و یک'],
    [1000, 'هزار'],
    [1405, 'هزار و چهارصد و پنج'],
    [2_000_100, 'دو میلیون و صد'],
  ])('says %d', (n, words) => expect(cardinal(n)).toBe(words))

  it('reads numbers inside a sentence', () => {
    expect(spokenNumbers('3 تا سیب، 1,200 تومن')).toBe('سه تا سیب، هزار و دویست تومن')
  })

  it('compares what was heard without marks, spaces and punctuation', () => {
    expect(similarity('گُلِ سرخ!', 'گل سرخ')).toBe(1)
    expect(similarity('می‌خوام 2 تا', 'میخوام دو تا.')).toBe(1)
    expect(similarity('پیرزن', 'پیرهن')).toBeCloseTo(0.8)
    expect(similarity('سلام', '')).toBe(0)
  })
})

describe('words the model misreads', () => {
  it('finds and replaces whole words only', () => {
    expect(misreadWords('آهای گرگ شکمو').map((r) => r.word)).toEqual(['شکمو', 'آهای'])
    expect(misreadWords('شکموها')).toEqual([])
    expect(replaceMisread('آهای پیرزن! شکمو')).toBe('آی پیرزن! پرخور')
  })
})
