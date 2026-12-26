import { describe, expect, it } from 'vitest'
import { naturally, needsTimes } from '@/application/phrasing'
import { concat, RATE, seconds, silence } from '@/domain/audio/signal'
import type { Segment } from '@/domain/production/segment'
import { shape } from '@/domain/production/shaping'
import { OWN_VOICE, type Take } from '@/domain/production/take'
import { phrasingOf, splicesFor } from '@/domain/prosody/perform'
import { restBetween, scoreOf } from '@/domain/prosody/score'
import { undrawn, withBreaths } from '@/domain/prosody/spelling'
import { letters, normalizeCharacters } from '@/domain/text/persian'

const tone = (hertz: number, length: number) => Float32Array.from({ length: length * RATE }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hertz * i) / RATE))

const restAfter = (text: string, word: string, manner = {}) => {
  const { words, rests } = scoreOf(text, { teller: true, ...manner })
  return rests.find(({ after }) => words[after] === word)?.seconds ?? 0
}
const stretchOf = (text: string, word: string, manner = {}) => {
  const { words, stretches } = scoreOf(text, manner)
  return stretches.find((one) => words[one.word] === word)
}

describe('where a text rests', () => {
  it('a sentence rests longer than a comma, and a question that waits for children longest', () => {
    const comma = restAfter('رفت، خوابید.', 'رفت')
    const sentence = restAfter('آمد. خوابید.', 'آمد')
    const question = restAfter('کجا بود؟ زیر میز!', 'بود')
    expect(comma).toBeGreaterThan(0.2)
    expect(sentence).toBeGreaterThan(comma)
    expect(question).toBeGreaterThan(sentence)
  })
  it('the teller stops before what is sudden', () => expect(restAfter('همه‌جا ساکت بود، ناگهان در باز شد.', 'بود')).toBe(0.7))
  it('characters rest less, sad ones more than excited ones, and as much as is wished', () => {
    const text = 'رفت. آمد.'
    expect(restAfter(text, 'رفت', { teller: false })).toBeLessThan(restAfter(text, 'رفت'))
    expect(restAfter(text, 'رفت', { mood: 'sad' })).toBeGreaterThan(restAfter(text, 'رفت', { mood: 'excited' }))
    expect(restAfter(text, 'رفت', { rests: 1.4 })).toBeCloseTo(0.7)
  })
  it('there is no rest inside of a phrase or after the last word', () => expect(scoreOf('گربهٔ کوچولوی من خوابید.').rests).toEqual([]))
})

describe('which words are drawn out', () => {
  it('as the writer spelled it, the more letters the more', () => {
    expect(stretchOf('سلاااام بچه‌ها!', 'سلاااام')!.by).toBeGreaterThan(stretchOf('خیییلی خوب بود.', 'خیییلی')!.by)
    expect(stretchOf('هههه! چه بامزه.', 'هههه')).toBeUndefined()
  })
  it('calls, doubled words and the word before «…»', () => {
    expect(stretchOf('وای! چه بزرگ.', 'وای')!.by).toBeGreaterThan(1)
    expect(scoreOf('یواش یواش رفت.').stretches).toHaveLength(1)
    expect(stretchOf('رفت و رفت و رفت… تا رسید.', 'رفت')).toMatchObject({ ending: true })
  })
  it('counting twice is not leaning on a word', () => expect(scoreOf('یک یک دو سه').stretches).toEqual([]))
  it('the models get the usual spelling, and the recogniser is not blamed for it', () => {
    expect(undrawn('سلاااام، خیییلی خوبه! هههه')).toBe('سلام، خیلی خوبه! هههه')
    expect(undrawn('آاااخ')).toBe('آخ')
    expect(letters('سلاااام')).toBe(letters('سلام'))
  })
  it('a drawn line in a word («ـــ») means the same after a vowel', () => {
    expect(normalizeCharacters('سلاـــم')).toBe('سلااام')
    expect(normalizeCharacters('کـتاب')).toBe('کتاب')
  })
})

describe('breaths in long sentences', () => {
  it('go between two thoughts', () => {
    expect(withBreaths('تی‌تی توی سبد رو نگاه کرد و چشم‌هاش گرد شد.')).toBe('تی‌تی توی سبد رو نگاه کرد، و چشم‌هاش گرد شد.')
    expect(withBreaths('یکی از بچه‌ها دوربین رو برداشت تا ازشون عکس بگیره.')).toBe('یکی از بچه‌ها دوربین رو برداشت، تا ازشون عکس بگیره.')
  })
  it('not into a phrase, not into a short sentence, and not twice', () => {
    for (const text of ['خونهٔ مادربزرگ مهربون و پیر نازنین ته یه کوچهٔ باریک بود.', 'نشست و نگاه کرد.', 'نازنین دستش رو کرد توی کیف، و چراغ رو درآورد.']) expect(withBreaths(text)).toBe(text)
  })
})

it('between two lines the words decide', () => {
  expect(restBetween('مریم گفت:', 'سلام!', false)).toBeLessThan(restBetween('سلام.', 'سلام!', false))
  expect(restBetween('رفت و رفت…', 'رسید.', true)).toBeGreaterThan(restBetween('رفت.', 'رسید.', true))
  expect(restBetween('رفت.', 'ناگهان در باز شد.', true)).toBeCloseTo(0.7)
})

describe('on a sound', () => {
  const said = tone(200, 0.6)
  const text = 'رفت. آمد.'
  const heard = [{ text: 'رفت', start: 0.1, end: 0.2 }, { text: 'آمد', start: 1, end: 1.1 }]
  const score = scoreOf(text, { teller: true })
  it('makes the silence that is there as long as it should be, at any speed', () => {
    const sound = concat([said, silence(0.2), said])
    for (const speed of [1, 0.8]) {
      const splices = splicesFor(phrasingOf(score, sound, heard), speed)
      expect(seconds(shape(sound, { speed, splices }).sound)).toBeCloseTo(1.2 / speed + 0.5, 1)
    }
  })
  it('shortens one that is much too long', () => {
    const sound = concat([said, silence(1.5), said])
    const splices = splicesFor(phrasingOf(score, sound, [heard[0]!, { text: 'آمد', start: 2.2, end: 2.3 }]))
    expect(seconds(shape(sound, { splices }).sound)).toBeCloseTo(1.7, 1)
  })
  it('lets a short call run into what follows', () => expect(scoreOf('وای! سلام همسایه. خوبی؟').rests.map(({ full }) => Boolean(full))).toEqual([false, true]))
  it('never cuts into a voice that goes on, but tells of it', () => expect(phrasingOf(score, tone(200, 1.4), heard)).toEqual({ rests: [], paces: [], missed: 1 }))

  const segment: Segment = { id: 'a', speaker: 'راوی', mood: 'neutral', text, lineIds: ['a'] }
  const take = { seed: 1, voiceId: 'v', audio: concat([said, silence(0.2), said]), words: heard } as unknown as Take
  it('leaves alone what the user did, what a person said, and everything when that is wished', () => {
    expect(naturally(segment, take).splices).toHaveLength(1)
    expect(naturally(segment, take, 'natural', { splices: [{ from: 0.7, to: 0.7, silence: 1 }] }).splices).toEqual([])
    expect(naturally(segment, { ...take, voiceId: OWN_VOICE }).splices).toEqual([])
    expect(naturally(segment, take, 'none')).toMatchObject({ splices: [], paces: [] })
  })
  it('knows which takes have to be heard once more', () => {
    expect(needsTimes(take)).toBe(false)
    expect(needsTimes({ ...take, words: undefined })).toBe(true)
    expect(needsTimes({ ...take, words: undefined, voiceId: OWN_VOICE })).toBe(false)
  })
})
