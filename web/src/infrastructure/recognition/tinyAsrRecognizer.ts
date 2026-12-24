import type { OnProgress, Recognizer } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { WorkerClient } from '../workerRpc'
import TinyAsrWorker from './tinyAsr.worker?worker'

/** Telegram's TinyASR: Persian speech to text in this page. */
export class TinyAsrRecognizer implements Recognizer {
  private readonly worker = new WorkerClient(new TinyAsrWorker())

  prepare(onProgress: OnProgress): Promise<void> {
    return this.worker.call('prepare', [], onProgress)
  }

  transcribe(sound: Samples): Promise<string> {
    return this.worker.call('transcribe', [sound])
  }
}
