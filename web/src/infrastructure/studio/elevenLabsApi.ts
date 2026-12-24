const API = 'https://api.elevenlabs.io/v1'

/** What a key must be allowed to do for everything here; ElevenLabs gives a new key only what is ticked. */
const missing = (permission: string) => `این کلید اجازهٔ «${permission}» را ندارد. در سایت ElevenLabs، بخش Developers ← API Keys، دسترسی‌های این کلید را باز کن: Text to Speech، Sound Effects، Music Generation، Voices (Write)، Voice Generation و User (Read). یا کلید تازه‌ای بدون محدودیت بساز.`

export class ElevenLabsError extends Error {
  constructor(
    message: string,
    /** Their own name of the problem, like `voice_not_found`. */
    readonly code?: string,
  ) {
    super(`ElevenLabs: ${message}`)
  }
}

/** ElevenLabs, called straight from the page with the user's own key. The key goes nowhere else. */
export class ElevenLabsApi {
  constructor(private readonly key: string) {}

  async ask(path: string, body?: object | FormData): Promise<Response> {
    const isForm = body instanceof FormData
    const response = await fetch(`${API}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'xi-api-key': this.key, ...(body && !isForm && { 'content-type': 'application/json' }) },
      body: isForm ? body : body && JSON.stringify(body),
    })
    if (response.ok) return response
    const detail = await response.json().then(({ detail }: { detail?: { message?: string; status?: string } | string }) => (typeof detail === 'string' ? { message: detail, status: undefined } : detail), () => undefined)
    const permission = /missing the permission (\w+)/u.exec(detail?.message ?? '')?.[1]
    if (permission) throw new ElevenLabsError(missing(permission), detail?.status)
    if (/safety guidelines/iu.test(detail?.message ?? '')) throw new ElevenLabsError('این متن را به خاطر قانون‌های ایمنی‌اش نپذیرفت. اگر توصیف صداست، سن کودک یا کلمه‌هایی مثل child، childlike، girl و boy را بردار و گویندهٔ بزرگسال را توصیف کن، مثلاً: An Iranian woman in her twenties, an animation voice actress…', detail?.status)
    if (/not available for free users/iu.test(detail?.message ?? '')) throw new ElevenLabsError(`${path.startsWith('music') ? 'ساخت آهنگ' : 'این کار'} در پلن رایگان نیست و پلن پولی می‌خواهد. سازندهٔ دیگری انتخاب کن.`, detail?.status)
    throw new ElevenLabsError(detail?.message ?? `HTTP ${response.status}`, detail?.status)
  }
}
