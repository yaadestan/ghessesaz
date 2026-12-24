import type { OnProgress, Recognizer } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import type { HeardWord } from '@/domain/text/passage'
import { WorkerClient } from '../workerRpc'
import TinyAsrWorker from './tinyAsr.worker?worker'

/** Telegram's TinyASR: Persian speech to text in this page. */
export class TinyAsrRecognizer implements Recognizer {
  private readonly worker = new WorkerClient(new TinyAsrWorker())

  prepare(onProgress: OnProgress): Promise<void> {
    return this.worker.call('prepare', [], onProgress)
  }

  words(sound: Samples): Promise<HeardWord[]> {
    return this.worker.call('words', [sound])
  }

  async transcribe(sound: Samples): Promise<string> {
    return (await this.words(sound)).map(({ text }) => text).join(' ')
  }
}
