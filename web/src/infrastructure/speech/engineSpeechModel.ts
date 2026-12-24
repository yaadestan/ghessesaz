import type { OnProgress, SpeechModel, SpeechRequest, VoiceLatents } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { PAUSE, TEMPERATURE } from './settings'

interface EngineStatus {
  state: 'missing' | 'downloading' | 'ready' | 'failed'
  progress: number
  error?: string
}

async function ask(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/${path}`, init)
  if (response.ok) return response
  const detail = await response.json().then((body: { detail?: unknown }) => body.detail, () => undefined)
  throw new Error(typeof detail === 'string' ? detail : `HTTP ${response.status}`)
}

const floats = async (response: Response) => new Float32Array(await response.arrayBuffer())

/** Pokka in the local engine (engine/): the processor's full speed. */
export class EngineSpeechModel implements SpeechModel {
  static async isRunning(): Promise<boolean> {
    try {
      const response = await fetch('/api/status', { signal: AbortSignal.timeout(2000) })
      return response.ok && Boolean(response.headers.get('content-type')?.includes('json'))
    } catch {
      return false
    }
  }

  async prepare(onProgress: OnProgress): Promise<void> {
    const status = async () => (await (await ask('status')).json()) as EngineStatus
    if ((await status()).state !== 'ready') await ask('model', { method: 'POST' })
    for (;;) {
      const { state, progress, error } = await status()
      if (state === 'ready') return
      if (state === 'failed') throw new Error(error ?? 'the model could not be downloaded')
      onProgress(progress, `${Math.round(progress * 100)}٪`)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }

  async encodeVoice(clip: Samples): Promise<VoiceLatents> {
    return floats(await ask('voice', { method: 'POST', body: clip }))
  }

  async speak({ text, voice, seed }: SpeechRequest): Promise<Samples> {
    const query = new URLSearchParams({ text, seed: String(seed), temperature: String(TEMPERATURE), pause: String(PAUSE) })
    return floats(await ask(`speech?${query}`, { method: 'POST', body: voice }))
  }
}
