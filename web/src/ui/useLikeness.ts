import { shallowReactive } from 'vue'
import type { Samples } from '@/domain/audio/signal'
import { voiceEar } from './services'

const known = new WeakMap<Samples, { like?: number }>()

/** How much a clip is like the calm one of its character; nothing while it is not known, or when no engine can tell. */
export function likenessOf(clip: Samples, calm: Samples): number | undefined {
  let found = known.get(clip)
  if (!found) {
    const told = (found = shallowReactive<{ like?: number }>({}))
    known.set(clip, told)
    voiceEar().then((ear) => ear?.alike(clip, calm)).then((like) => (told.like = like), () => known.delete(clip))
  }
  return found.like
}
