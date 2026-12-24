import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Assistant, Message } from '@/application/ports'
import { bareScript, checkStory, correctScript, piecesOf, writeScript } from '@/application/writeScript'
import { DEFAULT_WISHES } from '@/domain/story/promptWishes'
import { spokenWords } from '@/domain/story/scriptReview'
import { firstChoice, writingModels } from '@/domain/story/writers'
import { ChatAssistant } from '@/infrastructure/assistant/chatAssistant'

const never = new AbortController().signal
const line = 'راوی: یکی بود یکی نبود یه خرس کوچولو بود که خوابش نمی‌برد.'
const fake = (answers: string[]) => {
  const asked: Message[][] = []
  const assistant: Assistant = { models: async () => [], ask: async (messages, onText) => (asked.push([...messages]), onText(answers[0]!), answers.shift()!) }
  return { assistant, asked }
}

describe('writing with an assistant', () => {
  it('takes the script out of its code block', () => {
    expect(bareScript('حتماً!\n```text\nراوی: سلام.\n```\nخوب بود؟')).toBe('راوی: سلام.')
    expect(bareScript('```\nراوی: سل')).toBe('راوی: سل')
    expect(bareScript(' راوی: سلام. ')).toBe('راوی: سلام.')
  })
  it('asks for a long script in parts and says how many words are left', async () => {
    const part = Array(60).fill(line).join('\n')
    const { assistant, asked } = fake([part, part, part])
    const script = await writeScript(assistant, 'قصه', { ...DEFAULT_WISHES, minutes: 20 }, () => {}, never)
    expect(script.split('\n')).toHaveLength(180)
    expect(asked.map((messages) => messages.length)).toEqual([1, 3, 5])
    const written = spokenWords(part)
    expect(asked[1]!.at(-1)!.content).toContain(`about ${Math.round((2600 - written) / 2)}`)
    expect(asked[2]!.at(-1)!.content).toContain('finish the story')
  })
  it('refuses an answer that is no script', async () => {
    await expect(writeScript(fake(['متأسفم، نمی‌توانم.']).assistant, 'قصه', DEFAULT_WISHES, () => {}, never)).rejects.toThrow('متأسفم')
  })
  it('corrects a short script at once and a long one in pieces that hold every line', async () => {
    const short = fake([line])
    await correctScript(short.assistant, 'قصه', DEFAULT_WISHES, line, [{ text: '', request: 'Fix it.' }], () => {}, never)
    expect(short.asked).toHaveLength(1)
    const script = Array(5).fill([...Array(40).fill(line), '~ 1'].join('\n')).join('\n')
    const pieces = piecesOf(script)
    expect(pieces.length).toBeGreaterThan(1)
    expect(pieces.join('\n')).toBe(script)
    const long = fake(pieces.map(() => line))
    await correctScript(long.assistant, 'قصه', DEFAULT_WISHES, script, [{ text: '', request: 'Fix it.' }], () => {}, never)
    expect(long.asked).toHaveLength(pieces.length)
  })
  it('has the plot checked, and tells an answer without a list from a clean one', async () => {
    const found = '- Six lamps before the wind and six after it, yet three were lost; let three remain. | قبل و بعد از باد شش چراغ هست، ولی سه تا گم شده.\n2. The cake comes from nowhere | کیک از کجا آمد؟'
    expect((await checkStory(fake([found]).assistant, line, never)).map(({ text }) => text)).toEqual(['قبل و بعد از باد شش چراغ هست، ولی سه تا گم شده.', 'کیک از کجا آمد؟'])
    expect(await checkStory(fake(['OK.']).assistant, line, never)).toEqual([])
    await expect(checkStory(fake(['قصهٔ قشنگی است.']).assistant, line, never)).rejects.toThrow('قشنگی')
  })
  it('offers only models that write', () => {
    expect(writingModels(['models/gemini-flash-latest', 'models/text-embedding-004', 'gpt-4o-audio', 'models/imagen-4'])).toEqual(['gemini-flash-latest'])
    expect(firstChoice('gemini', ['gemini-a', 'gemini-flash-latest', 'gemini-z'])).toBe('gemini-flash-latest')
    expect(firstChoice('openai', [])).toBe('')
  })
})

describe('the chat API', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answers = (body: string, status = 200) => {
    const call = vi.fn(async (_: string, __?: RequestInit) => new Response(body, { status }))
    vi.stubGlobal('fetch', call)
    return call
  }
  const piece = (content: string, end: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: end }] })}\n\n`
  it('reads the stream', async () => {
    const call = answers(`: hello\n\n${piece('سلا')}${piece('م')}${piece('', 'stop')}data: [DONE]\n\n`)
    const seen: string[] = []
    expect(await new ChatAssistant('https://a.b/v1/chat/completions', 'k', 'm').ask([], (text) => seen.push(text), never)).toBe('سلام')
    expect(seen).toEqual(['سلا', 'سلام'])
    expect(call.mock.calls[0]![0]).toBe('https://a.b/v1/chat/completions')
  })
  it('says what went wrong', async () => {
    const ask = () => new ChatAssistant('https://a.b/v1/', 'k', 'm').ask([], () => {}, never)
    answers(piece('نصف', 'length'))
    await expect(ask()).rejects.toThrow('سقف طول')
    answers('[{"error":{"message":"Please pass a valid API key"}}]', 400)
    await expect(ask()).rejects.toThrow('کلید API درست نیست')
    answers('{"error":{"message":"slow down"}}', 429)
    await expect(ask()).rejects.toThrow('سهمیه')
  })
})
