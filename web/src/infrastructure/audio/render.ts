import type { Assess } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import type { Backing, Clip } from '@/domain/production/timeline'
import type { Recipe } from '@/domain/synthesis/recipe'
import { WorkerClient } from '../workerRpc'
import type { Ending } from './render.worker'
import RenderWorker from './render.worker?worker'

export type Format = 'mp3' | 'm4b' | 'wav' | 'parts'

/** The finished story as a file. The worker goes with its copy of the sounds. */
export async function render(format: Format, clips: readonly Clip[], backing: Backing, ending: Ending, onShare?: (share: number) => void): Promise<Blob> {
  const worker = new RenderWorker()
  try {
    return await new WorkerClient(worker).call<Blob>(format, [clips, backing, ending], onShare)
  } finally {
    worker.terminate()
  }
}

let worker: WorkerClient | undefined
const helper = () => (worker ??= new WorkerClient(new RenderWorker()))
export const assess: Assess = (...take) => helper().call('assess', take)
export const synthesize = (recipe: Recipe) => helper().call<Samples>('synthesize', [recipe])
