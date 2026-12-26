import { describe, expect, it } from 'vitest'
import { reviewScript } from '@/domain/story/scriptReview'
import { DEFAULT_WISHES } from '@/domain/story/promptWishes'
import { change } from '@/domain/story/script'
import { parseScript, titleOf } from '@/domain/story/scriptParser'
import { respell } from '@/domain/text/lexicon'
import { spokenNumbers } from '@/domain/text/persian'

let id = 0
const read = (text: string) => parseScript(text, () => String(++id)).map((entry) => (entry.kind === 'speech' ? `${entry.speaker}(${entry.mood}): ${entry.text}` : entry.kind === 'pause' ? `~${entry.seconds}` : `*${entry.label}`))

describe('ways to write a script', () => {
  it.each([
    ['گرگ: «سلام خاله جان!»', ['گرگ(neutral): سلام خاله جان!']],
    ['پیرزن: "سلام"', ['پیرزن(neutral): سلام']],
    ['آقای گرگ (عصبانی): «برو!»', ['آقای گرگ(angry): برو!']],
    ['گرگ [ترسیده]: کمک', ['گرگ(afraid): کمک']],
    ['- گرگ: سلام', ['گرگ(neutral): سلام']],
    ['گرگ: «اول» و بعد «دوم»', ['گرگ(neutral): «اول» و بعد «دوم»']],
  ])('%s', (text, wanted) => expect(read(text)).toEqual(wanted))

  it('leaves prose with a quote to the narrator', () => {
    expect(read('پیرزن با خودش فکر کرد: «چه کنم؟»')[0]).toMatch(/^راوی/u)
    expect(read('پیرزن گفت: «سلام.»')).toEqual(['راوی(neutral): پیرزن گفت:', 'پیرزن(neutral): سلام.'])
  })
  it('does not take a time for a name', () => expect(read('ساعت ۱۰:۳۰ بود و همه خواب بودند.')).toEqual(['راوی(neutral): ساعت 10:30 بود و همه خواب بودند.']))
  it('keeps a quote in a quote whole', () => expect(read('گرگ گفت: «مادرت گفت «بیا» و رفت.»').at(-1)).toBe('گرگ(neutral): مادرت گفت «بیا» و رفت.'))
  it('takes the beginning of a story for a title only when it stands alone', () => {
    expect(read('یکی بود یکی نبود\nگرگ: سلام')).toHaveLength(2)
    expect(read('یکی بود یکی نبود\n\nگرگ: سلام')).toHaveLength(1)
    expect(read('شنل قرمزی\nگرگ: سلام')).toHaveLength(1)
  })
  it('does not take the first words of a dialogue with dashes for a title', () => expect(read('- سلام\n- علیک سلام')).toHaveLength(2))
  it.each(['(صدای آرام)', '[صدای خیلی بلند و لرزان]', '(با خنده)', '(با صدای لرزان)'])('%s is how somebody speaks, and no sound', (text) => expect(read(`${text}\nگرگ: سلام`)).toEqual(['گرگ(neutral): سلام']))
  it('still hears soft rain', () => expect(read('(صدای آرام باران)')).toEqual(['*صدای آرام باران']))
  it.each([
    ['[سکوت ۱ ثانیه]', '~1'], ['(مکث)', '~1'], ['(مکث کوتاه)', '~0.5'], ['[pause: 1.5s]', '~1.5'], ['~ ۱٫۵', '~1.5'],
    ['[صدا: رعد و برق]', '*رعد و برق'], ['(صدای در)', '*صدای در'], ['[SFX: door creaks]', '*door creaks'],
  ])('%s is a pause or a sound', (text, wanted) => expect(read(text)).toEqual([wanted]))
  it.each([
    ['علی: (با خنده) سلام!', ['علی(happy): سلام!']],
    ['علی: سلام (آرام) خوبی؟', ['علی(neutral): سلام خوبی؟']],
    ['علی: سلام (مکث کوتاه) خوبی؟', ['علی(neutral): سلام', '~0.5', 'علی(neutral): خوبی؟']],
    ['علی: خانه (همان که آبی بود) سوخت.', ['علی(neutral): خانه (همان که آبی بود) سوخت.']],
    ['یک روز علی (با مادرش) رفت.', ['راوی(neutral): یک روز علی (با مادرش) رفت.']],
    ['> علی: سلام', ['علی(neutral): سلام']],
    ['1. علی: سلام', ['علی(neutral): سلام']],
    ['**صحنه اول: جنگل**\nعلی: سلام', ['علی(neutral): سلام']],
    ['صحنهٔ ۲\nعلی: سلام', ['علی(neutral): سلام']],
    ['عنوان: روباه زیرک\nعلی: سلام', ['علی(neutral): سلام']],
    ['فصل اول: جنگل', ['راوی(neutral): فصل اول: جنگل']],
    ['علی: سلام\n* * *\n***\nعلی: برو', ['علی(neutral): سلام', 'علی(neutral): برو']],
  ])('reads %s', (text, wanted) => expect(read(text)).toEqual(wanted))

  it.each([
    ['یک روز گرگ گفت: «سلام.»', 'گرگ(neutral): سلام.'],
    ['شب که شد مادر گفت: «بخواب.»', 'مادر(neutral): بخواب.'],
    ['شب شد و مادر گفت: «بخواب.»', 'مادر(neutral): بخواب.'],
    ['چند روز بعد، شیر گفت: «برو.»', 'شیر(neutral): برو.'],
    ['گرگ یک روز گفت: «سلام.»', 'گرگ(neutral): سلام.'],
    ['گرگ نشست و گفت: «سلام.»', 'گرگ(neutral): سلام.'],
    ['علی نگاهی به مادرش کرد و گفت: «سلام.»', 'علی(neutral): سلام.'],
    ['فرشاد گفت: «سلام.»', 'فرشاد(neutral): سلام.'],
    ['شنل‌قرمزی رو به گرگ کرد و گفت: «سلام.»', 'شنل‌قرمزی(neutral): سلام.'],
    ['گرگ رو به پیرزن گفت: «سلام.»', 'گرگ(neutral): سلام.'],
    ['مادر رو کرد به بچه‌ها و گفت: «سلام.»', 'مادر(neutral): سلام.'],
    ['شخصیت‌ها: علی، سارا\nصحنه: یک اتاق کوچک\nعلی: سلام.', 'علی(neutral): سلام.'],
    ['شادی با عصبانیت گفت: «برو.»', 'شادی(angry): برو.'],
    ['خانم دلشاد پرسید: «کی؟»', 'دلشاد(neutral): کی؟'],
    ['علی گفت:\n«من می‌روم.»', 'علی(neutral): من می‌روم.'],
    ['علی گفت:\n\n- من می‌روم.', 'علی(neutral): من می‌روم.'],
    ['علی گفت: «بیا.\nبریم.»', 'علی(neutral): بیا. بریم.'],
  ])('knows who speaks in %s', (text, last) => expect(read(text).at(-1)).toBe(last))
  it.each([
    ['علی: قرارمان (آرامگاه حافظ) است.', 'علی(neutral): قرارمان (آرامگاه حافظ) است.'],
    ['علی: رفتیم (شهر شادی) و برگشتیم.', 'علی(neutral): رفتیم (شهر شادی) و برگشتیم.'],
    ['علی: (خیلی عصبانی) برو!', 'علی(angry): برو!'],
    ['علی: سلام (با خنده) بیا.', 'علی(neutral): سلام بیا.'],
    ['علی: سلام (خندان) بیا.', 'علی(neutral): سلام بیا.'],
    ['علی: سلام (گریه‌کنان) بیا.', 'علی(neutral): سلام بیا.'],
    ['علی: من (از ترس گرگ) فرار کردم.', 'علی(neutral): من (از ترس گرگ) فرار کردم.'],
    ['علی: او (با لبخند مادرش) آرام شد.', 'علی(neutral): او (با لبخند مادرش) آرام شد.'],
    ['علی: سلام.\n(با هم)', 'علی(neutral): سلام.'],
    ['علی: سلام.\n(می‌خندد)', 'علی(neutral): سلام.'],
    ['علی: سلام.\n(آرامگاه سعدی)', 'راوی(neutral): (آرامگاه سعدی)'],
    ['- راوی: گرگ گفت:\n- گرگ (عصبانی): وایسا!', 'گرگ(angry): وایسا!'],
  ])('leaves out only what is for the actor in %s', (text, last) => expect(read(text).at(-1)).toBe(last))
  it('an open quote does not swallow the next speaker', () => expect(read('علی: «سلام\nگرگ: خوبی؟')).toHaveLength(2))
  it('reads nothing of the head of a play', () => expect(read('شخصیت‌ها: علی، سارا\nصحنه: یک اتاق کوچک\nعلی: سلام.')).toHaveLength(1))
  it('says so when nothing can be spoken', () => expect(reviewScript('گرگ: …', DEFAULT_WISHES)).toHaveLength(1))
})

it('names a story by its title or its first sentence', () => {
  expect(titleOf('شنل قرمزی\nراوی: یکی بود.')).toBe('شنل قرمزی')
  expect(titleOf('راوی: یکی بود، یکی نبود. زیر گنبد کبود.')).toBe('یکی بود، یکی نبود')
  expect(titleOf('در روزگاری خیلی خیلی دور در یک جنگل بزرگ گرگی زندگی می‌کرد که')!.length).toBeLessThanOrEqual(40)
  expect(titleOf('\n')).toBeUndefined()
  expect(titleOf('قد او ۱٫۵ متر بود. رفت.')).toBe('قد او 1.5 متر بود')
  expect(titleOf('ساعت ۱۰:۳۰ بود.')).toBe('ساعت 10:30 بود')
})

it.each([['3.5 متر', 'سه و نیم متر'], ['0.5', 'نیم'], ['2٫25', 'دو ممیز بیست و پنج'], ['1.05', 'یک ممیز صفر پنج'], ['سال 1400. بعد', 'سال هزار و چهارصد. بعد'], ['1,250', 'هزار و دویست و پنجاه'], ['روز 3ام', 'روز سوم'], ['طبقه‌ی 3م', 'طبقه‌ی سوم'], ['3مین', 'سومین'], ['30ام', 'سی‌ام'], ['21 ام', 'بیست و یکم'], ['10مین', 'دهمین'], ['5 متر', 'پنج متر'], ['007', 'صفر صفر هفت'], ['1234567890123', 'یک دو سه چهار پنج شش هفت هشت نه صفر یک دو سه'], ['10:05', 'ده:پنج']])('says %s', (text, said) => expect(spokenNumbers(text)).toBe(said))

it('changes a word and not a part of another one', () => {
  expect(respell('من می‌روم', [{ word: 'می', use: 'مِی' }])).toBe('من می‌روم')
  expect(respell('می‌رود لب رود', [{ word: 'رود', use: 'رُود' }])).toBe('می‌رود لب رُود')
  expect(respell('گل‌ها', [{ word: 'گل', use: 'گُل' }])).toBe('گُل‌ها')
})

it('writes edited lines with the letters of the program', () => {
  const entries = parseScript('گرگ: سلام', () => 'a')
  expect(change(entries, 'a', { text: 'بزي ۲' })[0]).toMatchObject({ text: 'بزی 2' })
})
