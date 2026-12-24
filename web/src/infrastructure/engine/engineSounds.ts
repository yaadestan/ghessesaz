import type { OnProgress, SoundGenerator, SoundRequest } from '@/application/ports'
import type { Makeable } from '@/domain/library/soundBrief'
import type { Samples } from '@/domain/audio/signal'
import { ask, checkVersion, floats, modelReady, statusOf } from './engineApi'

const NEEDED = 3
const pathOf = (kind: Makeable) => `sounds/${kind === 'music' ? 'music' : 'effect'}`

/** Stable Audio 3 Small in the local engine: free, and without the internet once its model is downloaded. */
export class EngineSounds implements SoundGenerator {
  async isReady(kinds: readonly Makeable[]): Promise<boolean> {
    await checkVersion(NEEDED)
    const states = await Promise.all([...new Set(kinds.map(pathOf))].map(statusOf))
    return states.every(({ state }) => state === 'ready')
  }

  async prepare(kinds: readonly Makeable[], onProgress: OnProgress): Promise<void> {
    for (const path of new Set(kinds.map(pathOf))) await modelReady(path, `${path}/model`, onProgress)
  }

  async generate({ kind, prompt, seconds }: SoundRequest): Promise<Samples> {
    const query = new URLSearchParams({ prompt, seconds: String(Math.max(0.5, Math.min(120, seconds))), seed: String(Math.floor(Math.random() * 2 ** 31)) })
    return floats(await ask(`${pathOf(kind)}?${query}`, { method: 'POST' }))
  }
}
