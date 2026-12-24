const API = 'https://api.elevenlabs.io'

/** What a key can be allowed to do, by the words of the error and the words of their site. */
const PERMISSIONS: Record<string, string> = {
  text_to_speech: 'Text to Speech',
  speech_to_speech: 'Voice Changer (Speech to Speech)',
  speech_to_text: 'Speech to Text',
  sound_generation: 'Sound Effects',
  audio_isolation: 'Audio Isolation',
  music_generation: 'Music Generation',
  voices_read: 'Voices (Read)',
  voices_write: 'Voices (Write)',
  voice_generation: 'Voice Generation',
  user_read: 'User (Read)',
}

/** ElevenLabs gives a new key only what is ticked. */
const missing = (permission: string) =>
  `این کلید اجازهٔ «${PERMISSIONS[permission] ?? permission}» را ندارد. در سایت ElevenLabs، بخش Developers ← API Keys، دسترسی‌های این کلید را باز کن: Text to Speech، Voice Changer، Speech to Text، Sound Effects، Audio Isolation، Music Generation، Voices (Write)، Voice Generation و User (Read). یا کلید تازه‌ای بدون محدودیت بساز.`

export class ElevenLabsError extends Error {
  constructor(
    message: string,
    /** Their own name of the problem, like `voice_not_found`. */
    readonly code?: string,
  ) {
    super(`ElevenLabs: ${message}`)
  }
}

interface Detail {
  message?: string
  /** Older answers name the problem here, newer ones in `code`. */
  status?: string
  code?: string
}

/** The reason in words for a person, when it is one that they can do something about. */
function inPersian(status: number, code: string, message: string, path: string): string | undefined {
  const permission = /missing the permission (\w+)/u.exec(message)?.[1]
  if (permission) return missing(permission)
  if (/safety guidelines/iu.test(message)) return 'این متن را به خاطر قانون‌های ایمنی‌اش نپذیرفت. اگر توصیف صداست، سن کودک یا کلمه‌هایی مثل child، childlike، girl و boy را بردار و گویندهٔ بزرگسال را توصیف کن، مثلاً: An Iranian woman in her twenties, an animation voice actress…'
  if (/not available for free users/iu.test(message) || /subscription_required|feature_not_available|paid_plan_required/u.test(code)) return `${path.startsWith('v1/music') ? 'ساخت آهنگ' : 'این کار'} در پلن تو نیست و پلن بالاتر می‌خواهد (پلن رایگان خیلی چیزها را ندارد).`
  if (status === 402 || /quota_exceeded|insufficient_credits/u.test(code)) return 'اعتبار حسابت برای این کار کافی نیست. در سایت ElevenLabs اعتبار یا پلن را ببین.'
  if (/concurrent/u.test(code)) return 'چند کار هم‌زمان با این کلید در حال انجام است. کمی صبر کن و دوباره بزن.'
  if (/daily_generation_limit/u.test(code)) return 'به سقف روزانهٔ ساخت رسیده‌ای. فردا دوباره بزن.'
  if (status === 429) return 'درخواست‌ها پشت سر هم زیاد شد. یک دقیقه صبر کن و دوباره بزن.'
  if (/voice_limit_reached/u.test(code)) return 'جای صداهای حسابت پر است. در سایت ElevenLabs، بخش Voices، یکی را که لازم نداری پاک کن.'
  if (/copyrighted_material/u.test(code)) return 'این صدا با یک اثر دارای حق نشر یکی شناخته شد و پذیرفته نشد.'
  if (status === 401) return 'این کلید پذیرفته نشد. کلید را دوباره از سایت ElevenLabs بردار.'
  if (status >= 500) return 'سرویس ElevenLabs الان جواب نمی‌دهد. کمی بعد دوباره بزن.'
}

/** ElevenLabs, called straight from the page with the user's own key. The key goes nowhere else. */
export class ElevenLabsApi {
  constructor(private readonly key: string) {}

  /** A path without a version is one of `v1`. */
  async ask(path: string, body?: object | FormData): Promise<Response> {
    const full = /^v\d\//u.test(path) ? path : `v1/${path}`
    const isForm = body instanceof FormData
    const response = await fetch(`${API}/${full}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'xi-api-key': this.key, ...(body && !isForm && { 'content-type': 'application/json' }) },
      body: isForm ? body : body && JSON.stringify(body),
    }).catch(() => {
      throw new ElevenLabsError('به آن وصل نشدم. اینترنت (یا فیلترشکن) را ببین و دوباره بزن.', 'network')
    })
    if (response.ok) return response
    const detail: Detail = await response.json().then(
      ({ detail }: { detail?: Detail | string }) => (typeof detail === 'string' ? { message: detail } : (detail ?? {})),
      () => ({}),
    )
    const code = detail.code ?? detail.status
    throw new ElevenLabsError(inPersian(response.status, `${detail.status} ${detail.code}`, detail.message ?? '', full) ?? detail.message ?? `HTTP ${response.status}`, code)
  }
}
