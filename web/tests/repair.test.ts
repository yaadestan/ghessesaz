import { describe, expect, it } from 'vitest'
import { moodFromDirection } from '@/domain/story/mood'
import { DEFAULT_WISHES, type PromptWishes } from '@/domain/story/promptWishes'
import { PROMPT_EXAMPLES } from '@/domain/story/scriptPrompt'
import { repairScript } from '@/domain/story/scriptRepair'
import { describeVoice, refusedWords } from '@/domain/casting/voiceBrief'
import { reviewScript } from '@/domain/story/scriptReview'
import { plainText } from '@/domain/story/delivery'

const fix = (script: string, wishes: Partial<PromptWishes> = {}) => repairScript(script, { ...DEFAULT_WISHES, performer: 'pokka', ...wishes })

describe('repairing an answer', () => {
  it('leaves a good script alone', () => {
    for (const performer of ['pokka', 'elevenlabs'] as const) expect(fix(PROMPT_EXAMPLES[performer], { performer })).toEqual({ script: PROMPT_EXAMPLES[performer], changes: [] })
  })
  it('knows more moods, and replaces those it cannot know', () => {
    expect(['متعجب', 'با تعجب', 'دستپاچه', 'خسته', 'شیطون'].map(moodFromDirection)).toEqual(['excited', 'excited', 'afraid', 'soft', 'happy'])
    expect(fix('ربات (گرسنه): سلام.').script).toBe('ربات (معمولی): سلام.')
    expect(fix('ربات (گرسنه): وای خدا، کمک!').script).toBe('ربات (ترسیده): وای خدا، کمک!'.replace('!', '…'))
  })
  it('calms fear and sorrow, not anger', () => {
    expect(fix('ربات (ترسیده): وای... وای... چراغه! سالمه؟!').script).toBe('ربات (ترسیده): وای... وای... چراغه… سالمه؟')
    expect(fix('ربات (غمگین): نه…! رفت!!').script).toBe('ربات (غمگین): نه… رفت…')
    expect(fix('گرگ (عصبانی): وایسا!').changes).toEqual([])
  })
  it('splits a long line after a sentence and keeps every word', () => {
    const text = 'یکی بود یکی نبود، یه خرس کوچولو بود که خیلی خوابش می‌اومد. '.repeat(5).trim()
    const lines = fix(`راوی (آرام و زمزمه): ${text}`).script.split('\n')
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.every((line) => line.startsWith('راوی (آرام و زمزمه): ') && line.length < 200)).toBe(true)
    expect(lines.map((line) => line.replace('راوی (آرام و زمزمه): ', '')).join(' ')).toBe(text)
  })
  it('never cuts inside a tag', () => {
    const text = `[whispers. slowly] ${'سلام خرس کوچولوی من که خیلی خوابت می‌آد. '.repeat(6)}`.trim()
    expect(fix(`راوی: ${text}`, { performer: 'elevenlabs' }).script.split('\n').map((line) => line.slice(6)).join(' ')).toBe(text)
  })
  it('gives a character one name, in its voice notes too', () => {
    expect(fix('خاله‌سوسکه: سلام.\nخاله سوسکه: خوبی؟\nخاله‌سوسکه: برو.\n@ خاله سوسکه | old voice').script).toBe('خاله‌سوسکه: سلام.\nخاله‌سوسکه: خوبی؟\nخاله‌سوسکه: برو.\n@ خاله‌سوسکه | old voice')
  })
  it('removes what was not asked for or not understood', () => {
    expect(fix('* در | 2 | door\nگرگ: [laughs] سلام.\n& جنگل | forest', { sounds: 'none' }).script).toBe('گرگ: سلام.')
    expect(fix('**گرگ**: سلام.').script).toBe('**گرگ**: سلام.')
  })
  it('leaves nothing of these for the review', () => {
    const script = `ربات (متعجب): شش تا هستن! صبر کنین.\nربات (ترسیده): وای... سبد! سبد داره می‌افته...\nربات (گیج): ها؟`
    const wishes = { ...DEFAULT_WISHES, performer: 'pokka', intro: 'none', outro: 'none', music: false, voices: false } as const
    expect(reviewScript(script, wishes)).toHaveLength(2)
    expect(reviewScript(repairScript(script, wishes).script, wishes)).toEqual([])
    expect(plainText(fix(script).script)).not.toContain('گیج')
  })
})

it('descriptions of young voices are found before the voice maker refuses them', () => {
  expect(refusedWords('Bright, childlike voice')).toEqual(['childlike'])
  expect(refusedWords('a cheerful seven-year-old girl')).toEqual(['seven-year-old', 'girl'])
  expect(refusedWords('An Iranian woman in her forties telling a story to children. A 45-year-old voice, 18 years old at heart')).toEqual([])
  for (const name of ['راوی', 'دختر', 'پسر', 'موش', 'گرگ', 'ربات']) expect(refusedWords(describeVoice(name))).toEqual([])
  const script = PROMPT_EXAMPLES.pokka.replace(/^(@ گرگ \|).*$/mu, '$1 A little boy')
  expect(reviewScript(script, { ...DEFAULT_WISHES, performer: 'pokka' }).map(({ text }) => text).join()).toContain('گرگ')
})
