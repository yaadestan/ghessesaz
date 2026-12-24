import type { OnProgress, SpeechModel, SpeechRequest, VoiceLatents } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { PAUSE, TEMPERATURE } from '../speech/settings'
import { ask, checkVersion, floats, modelReady } from './engineApi'

const NEEDED = 2

/** Pokka in the local engine: the processor's full speed. */
export class EngineSpeechModel implements SpeechModel {
  async prepare(onProgress: OnProgress): Promise<void> {
    await checkVersion(NEEDED)
    await modelReady('status', 'model', onProgress)
  }

  async encodeVoice(clip: Samples): Promise<VoiceLatents> {
    return floats(await ask('voice', { method: 'POST', body: clip }))
  }

  async speak({ text, voice, seed }: SpeechRequest): Promise<Samples> {
    const query = new URLSearchParams({ text, seed: String(seed), temperature: String(TEMPERATURE), pause: String(PAUSE) })
    return floats(await ask(`speech?${query}`, { method: 'POST', body: voice }))
  }
}
