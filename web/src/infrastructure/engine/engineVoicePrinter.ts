import type { VoicePrinter } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { ask, floats, statusOf } from './engineApi'

const NEEDED = 5

/** The local engine tells voices apart; the page alone cannot. */
export class EngineVoicePrinter implements VoicePrinter {
  /** An older engine cannot either, and a new one not before its models are there. */
  static async isThere(): Promise<boolean> {
    const { api = 1, state } = await statusOf('status')
    return api >= NEEDED && state === 'ready'
  }
  async print(sound: Samples) {
    return floats(await ask('likeness', { method: 'POST', body: sound }))
  }
}
