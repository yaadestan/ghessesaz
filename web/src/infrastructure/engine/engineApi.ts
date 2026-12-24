import type { OnProgress } from '@/application/ports'

interface EngineStatus {
  api?: number
  state: 'missing' | 'downloading' | 'ready' | 'failed'
  progress: number
  error?: string
}

/** The local engine (engine/), which serves this page too. */
export async function ask(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/${path}`, init)
  if (response.ok) return response
  const detail = await response.json().then((body: { detail?: unknown }) => body.detail, () => undefined)
  throw new Error(typeof detail === 'string' ? detail : `HTTP ${response.status}`)
}

export const floats = async (response: Response) => new Float32Array(await response.arrayBuffer())

export const statusOf = async (path: string) => (await (await ask(path)).json()) as EngineStatus

export async function engineIsRunning(): Promise<boolean> {
  try {
    const response = await fetch('/api/status', { signal: AbortSignal.timeout(2000) })
    return response.ok && Boolean(response.headers.get('content-type')?.includes('json'))
  } catch {
    return false
  }
}

/** @param needed the version of the engine's interface; see API in engine/ghessesaz_engine/api.py */
export async function checkVersion(needed: number): Promise<void> {
  if (((await statusOf('status')).api ?? 1) < needed) throw new Error('موتور روی کامپیوتر قدیمی است. پنجره‌اش را ببند و برنامه را دوباره باز کن.')
}

/** Waits for a model of the engine, after starting its download when it is not there. */
export async function modelReady(status: string, download: string, onProgress: OnProgress): Promise<void> {
  if ((await statusOf(status)).state !== 'ready') await ask(download, { method: 'POST' })
  for (;;) {
    const { state, progress, error } = await statusOf(status)
    if (state === 'ready') return
    if (state === 'failed') throw new Error(error ?? 'the model could not be downloaded')
    onProgress(progress, `${Math.round(progress * 100)}٪`)
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}
