import { describe, expect, it } from 'vitest'
import { genderHeard, guessGender } from '@/domain/casting/gender'
import { isNoisyReadyVoice, STOCK_VOICES, stockCast, type StockVoice } from '@/domain/casting/stockVoices'
import { briefFor, describeVoice } from '@/domain/casting/voiceBrief'
import { NARRATOR } from '@/domain/story/story'

const MEN: StockVoice[] = ['man', 'elder', 'wolf']

describe('man or woman', () => {
  it.each(['قنبر', 'مش قنبر', 'غلام‌رضا', 'آقای راد', 'پدر مریم', 'پیرمرد', 'حسنک', 'عمو نوروز', 'پادشاه', 'پدربزرگ', 'سعید'])('«%s» is a man', (name) => expect(guessGender(name)).toBe('man'))
  it.each(['نازنین', 'مادر علی', 'خانم بزی', 'شیرین', 'پیرزن', 'سعیده', 'حاج خانم', 'زن قنبر', 'مادربزرگ', 'بی‌بی', 'دخترخاله', 'خاله سوسکه', 'زیور', 'زیور همسایه', 'گلاب'])('«%s» is a woman', (name) => expect(guessGender(name)).toBe('woman'))
  it.each(['گرگ', 'ربات', 'موش', 'کلاغ', 'پسر', 'دختر', 'همسایه', NARRATOR])('«%s» may be either', (name) => expect(guessGender(name)).toBeUndefined())
  it('is told by the script before the name', () => {
    expect(guessGender('قنبر', 'Female, in her twenties, plays a boy')).toBe('woman')
    expect(guessGender('همسایه', 'Deep-voiced male, fifties')).toBe('man')
  })
  it('is told by how others call an unknown name', () => {
    expect(guessGender('صفر', '', 'سلام مش صفر، کجایی؟')).toBe('man')
    expect(guessGender('همدم', '', 'همدم خانم، بفرمایید تو!')).toBe('woman')
    expect(guessGender('مهمان', '', 'مهمان‌خانه پر از آدم بود.')).toBeUndefined()
  })
  it('is heard from the pitch of a clip', () => {
    const tone = (hertz: number) => Float32Array.from({ length: 48000 }, (_, i) => [1, 2, 3, 4].reduce((sum, k) => sum + (0.1 / k) * Math.sin((2 * Math.PI * hertz * k * i) / 24000), 0))
    expect(genderHeard(tone(115))).toBe('man')
    expect(genderHeard(tone(230))).toBe('woman')
    expect(genderHeard(tone(230), -10)).toBe('man')
  })
})

describe('ready voices', () => {
  const kindOf = (cast: Map<string, StockVoice>, name: string) => (MEN.includes(cast.get(name)!) ? 'man' : 'woman')
  it('never gives a man the voice of a woman, nor the other way round', () => {
    const men = ['قنبر', 'حسن', 'آقای راد', 'علی', 'پیرمرد']
    const women = ['نازنین', 'مریم', 'مادر علی', 'ننه', 'خانم بزی']
    const cast = stockCast([NARRATOR, ...men, ...women, 'گرگ', 'کلاغ'])
    expect(men.map((name) => kindOf(cast, name))).toEqual(men.map(() => 'man'))
    expect(women.map((name) => kindOf(cast, name))).toEqual(women.map(() => 'woman'))
    expect(cast.get(NARRATOR)).toBe('narrator')
  })
  it('gives each its own voice as long as there are enough', () => {
    const cast = stockCast([NARRATOR, 'قنبر', 'حسن', 'گرگ', 'مریم', 'ننه', 'کلاغ', 'موش'])
    expect(new Set(cast.values()).size).toBe(Object.keys(STOCK_VOICES).length)
    expect(cast.get('گرگ')).toBe('wolf')
    expect(cast.get('ننه')).toBe('grandmother')
  })
  it('knows the noisy ones of the first versions', () => {
    const clip = (noise: number) => Float32Array.from({ length: 96_000 }, (_, i) => (i % 24_000 < 18_000 ? 0.3 * Math.sin(i / 20) : 0) + noise * Math.sin(i * 1.7))
    expect(isNoisyReadyVoice(clip(0.006))).toBe(true)
    expect(isNoisyReadyVoice(clip(0.0006))).toBe(false)
  })
  it('follows the user', () => {
    expect(kindOf(stockCast(['گرگ'], () => 'woman'), 'گرگ')).toBe('woman')
    expect(kindOf(stockCast([NARRATOR], () => 'man'), NARRATOR)).toBe('man')
  })
})

describe('the description of a voice', () => {
  it('names the gender', () => {
    expect(describeVoice('قنبر', guessGender('قنبر'))).toContain('Adult male')
    expect(describeVoice('شیر', 'woman')).toContain('Adult female')
    expect(describeVoice('پدر', 'man')).toContain('friendly father')
  })
  it('of the script gives way when the user says otherwise', () => {
    const note = { description: 'Male, deep', lines: {} }
    expect(briefFor('گل', 'neutral', note, 'man').description).toContain('deep')
    expect(briefFor('گل', 'neutral', note, 'woman').description).toContain('female')
  })
})
