import type { Assistant, Message } from '@/application/ports'

interface Answer {
  error?: { message?: string } | string
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]
}

/** What went wrong, for the user; the service's own words follow. */
const PROBLEMS: Record<number, string> = {
  401: 'کلید API درست نیست.',
  402: 'اعتبار این حساب تمام شده است.',
  403: 'این کلید اجازهٔ این کار را ندارد، یا سرویس از کشور تو در دسترس نیست.',
  404: 'این مدل یا نشانی پیدا نشد.',
  413: 'درخواست برای این مدل زیادی بلند است.',
  429: 'سهمیهٔ این کلید فعلاً تمام شده است. کمی بعد دوباره بزن یا مدل دیگری انتخاب کن.',
}
const wordsOf = (error: Answer['error']) => (typeof error === 'string' ? error : (error?.message ?? ''))

/** Any service with OpenAI's chat API, called straight from the page with the user's own key. The key goes nowhere else. */
export class ChatAssistant implements Assistant {
  private readonly address: string
  constructor(
    address: string,
    private readonly key: string,
    private readonly model: string,
  ) {
    this.address = address.trim().replace(/\/+(?:chat\/completions)?$/u, '')
  }

  async models(): Promise<string[]> {
    const { data = [] } = (await (await this.call('models')).json()) as { data?: { id: string }[] }
    return data.map(({ id }) => id)
  }

  async ask(messages: readonly Message[], onText: (soFar: string) => void, signal: AbortSignal): Promise<string> {
    const response = await this.call('chat/completions', { method: 'POST', signal, body: JSON.stringify({ model: this.model, messages, stream: true }) })
    let text = ''
    let end: string | null | undefined
    let rest = ''
    const read = (line: string) => {
      const data = /^data:\s*(\{.*)$/u.exec(line.trim())?.[1]
      if (!data) return
      const { error, choices } = JSON.parse(data) as Answer
      if (error) throw new Error(wordsOf(error) || 'سرویس جواب را نیمه‌کاره گذاشت.')
      const [choice] = choices ?? []
      end = choice?.finish_reason ?? end
      if (choice?.delta?.content) onText((text += choice.delta.content))
    }
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + part.value).split('\n')
      rest = lines.pop()!
      lines.forEach(read)
    }
    read(rest)
    if (end === 'length') throw new Error('جواب این مدل نیمه‌کاره ماند، چون به سقف طولش رسید. مدل دیگری انتخاب کن یا قصه را کوتاه‌تر بخواه.')
    return text
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    let response: Response
    try {
      response = await fetch(`${this.address}/${path}`, { ...init, headers: { ...(this.key && { authorization: `Bearer ${this.key}` }), ...(init.body ? { 'content-type': 'application/json' } : {}) } })
    } catch (problem) {
      if (init.signal?.aborted) throw problem
      throw new Error('به این سرویس وصل نشدم. نشانی و اینترنت را ببین؛ بعضی سرویس‌ها هم از داخل مرورگر جواب نمی‌دهند.')
    }
    if (response.ok) return response
    const body: unknown = await response.json().catch(() => ({}))
    const said = wordsOf(((Array.isArray(body) ? body[0] : body) as Answer | undefined)?.error) // Gemini sends a list
    const status = /api key/iu.test(said) ? 401 : response.status
    throw new Error([PROBLEMS[status] ?? `سرویس خطا داد (${response.status}).`, said].filter(Boolean).join(' '))
  }
}
