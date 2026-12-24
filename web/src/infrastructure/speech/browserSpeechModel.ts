import type { OnProgress, SpeechModel, SpeechRequest, VoiceLatents } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { WorkerClient } from '../workerRpc'
import PokkaWorker from './pokka.worker?worker'

/** Pokka in this page: nothing to install, 490 MB the first time, on WebGPU when there is one. */
export class BrowserSpeechModel implements SpeechModel {
  private readonly worker = new WorkerClient(new PokkaWorker())

  prepare(onProgress: OnProgress): Promise<void> {
    return this.worker.call('prepare', [new URL('pokka/', document.baseURI).href], onProgress)
  }

  encodeVoice(clip: Samples): Promise<VoiceLatents> {
    return this.worker.call('encodeVoice', [clip])
  }

  speak({ text, voice, seed }: SpeechRequest): Promise<Samples> {
    return this.worker.call('speak', [text, voice, seed])
  }
}
