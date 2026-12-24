import { fewAtATime } from '@/application/keepOnDisk'
import type { DiskShelf, Kept, KeptKind } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { fromInt16, toInt16 } from '../audio/codec'
import { statusOf } from './engineApi'

const NEEDED = 4

async function call(path: string, init?: RequestInit, allowed?: number): Promise<Response> {
  const response = await fetch(`/api/keep${path}`, init).catch(() => {
    throw new Error('موتور روی کامپیوتر جواب نمی‌دهد. پنجره‌اش باز است؟')
  })
  if (response.ok || response.status === allowed) return response
  if (response.status === 507) throw new Error('جای خالی دیسک تمام شده است. کمی جا باز کن.')
  throw new Error(`پوشهٔ قصه‌ها خطا داد (${response.status}).`)
}

const at = (kind: KeptKind, id: string, query: Record<string, string> = {}) => `/${kind}/document?${new URLSearchParams({ id, ...query })}`
const json = (method: string, body: string): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body })

const hex = async (bytes: Int16Array<ArrayBuffer>) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')

/** The folder of the local engine. A sound is named by its content, so that it is written once. */
export class EngineShelf implements DiskShelf {
  /** Sounds are never changed, so each is read for its name once. */
  private readonly names = new WeakMap<Samples, string>()

  /** An older engine has no folder. */
  static async isThere(): Promise<boolean> {
    return ((await statusOf('status')).api ?? 1) >= NEEDED
  }

  async list() {
    return (await (await call('')).json()) as { folder: string; documents: Kept[] }
  }

  async keepSounds(sounds: readonly Samples[]): Promise<string[]> {
    const byName = new Map<string, Samples>()
    const names: string[] = []
    for (const sound of sounds) {
      const name = this.names.get(sound) ?? (await hex(toInt16(sound)))
      this.names.set(sound, name)
      byName.set(name, sound)
      names.push(name)
    }
    const missing = (await (await call('/missing', json('POST', JSON.stringify([...byName.keys()])))).json()) as string[]
    await fewAtATime(missing, async (name) => void (await call(`/sounds/${name}`, { method: 'PUT', body: toInt16(byName.get(name)!) })))
    return names
  }

  async sound(name: string): Promise<Samples> {
    const sound = fromInt16(new Int16Array(await (await call(`/sounds/${name}`)).arrayBuffer()))
    this.names.set(sound, name)
    return sound
  }

  async put(kind: KeptKind, id: string, { content, ...about }: Parameters<DiskShelf['put']>[2]) {
    // The content is JSON already.
    const body = `${JSON.stringify(about).slice(0, -1)},"content":${content}}`
    const response = await call(at(kind, id), json('PUT', body), 409)
    const { revision, detail } = (await response.json()) as { revision: string; detail?: string }
    if (detail) throw new Error('یک صدا روی دیسک نماند؛ دوباره تلاش می‌کنم.')
    return { done: response.ok, revision }
  }

  async read(kind: KeptKind, id: string): Promise<string> {
    return JSON.stringify(((await (await call(at(kind, id))).json()) as { content: unknown }).content)
  }

  async setRemoved(kind: KeptKind, id: string, removed: boolean, base?: string): Promise<void> {
    await call(at(kind, id, { removed: String(removed), ...(base && { base }) }), { method: 'PATCH' })
  }

  async delete(kind: KeptKind, id: string): Promise<void> {
    await call(at(kind, id), { method: 'DELETE' })
  }
}
