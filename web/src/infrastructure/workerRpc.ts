import type { OnProgress } from '@/application/ports'

type Outcome = { progress: [number, string] } | { result: unknown } | { error: string }
type Reply = { id: number; outcome: Outcome }
type Request = { id: number; method: string; args: never[] }
type Method = (onProgress: OnProgress, ...args: never[]) => Promise<unknown>

/** Page side: calls a method that runs in the worker. */
export class WorkerClient {
  private next = 1
  private readonly calls = new Map<number, { resolve(value: unknown): void; reject(error: Error): void; onProgress?: OnProgress }>()

  constructor(private readonly worker: Worker) {
    worker.onmessage = ({ data: { id, outcome } }: MessageEvent<Reply>) => {
      const call = this.calls.get(id)
      if (!call) return
      if ('progress' in outcome) return call.onProgress?.(...outcome.progress)
      this.calls.delete(id)
      if ('error' in outcome) call.reject(new Error(outcome.error))
      else call.resolve(outcome.result)
    }
    worker.onerror = (event) => {
      for (const { reject } of this.calls.values()) reject(new Error(event.message || 'the worker stopped'))
      this.calls.clear()
    }
  }

  call<T>(method: string, args: unknown[] = [], onProgress?: OnProgress): Promise<T> {
    const id = this.next++
    return new Promise<T>((resolve, reject) => {
      this.calls.set(id, { resolve: resolve as (value: unknown) => void, reject, onProgress })
      this.worker.postMessage({ id, method, args })
    })
  }
}

/** Worker side: calls run one at a time, in order. */
export function serve(methods: Record<string, Method>): void {
  let queue: Promise<unknown> = Promise.resolve()
  self.onmessage = ({ data: { id, method, args } }: MessageEvent<Request>) => {
    const reply = (outcome: Outcome) => self.postMessage({ id, outcome } satisfies Reply)
    queue = queue.then(async () => {
      try {
        reply({ result: await methods[method]!((share, what) => reply({ progress: [share, what] }), ...args) })
      } catch (error) {
        reply({ error: error instanceof Error ? error.message : String(error) })
      }
    })
  }
}
