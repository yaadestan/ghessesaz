import { shallowRef } from 'vue'
import type { Samples } from '@/domain/audio/signal'
import { wav } from '@/infrastructure/audio/codec'

/** One sound at a time in the whole page: samples of the program's own, or the address of a file. */
export type Sound = Samples | string

const audio = new Audio()
const playing = shallowRef<string>()
let made = ''

function stop() {
  audio.pause()
  playing.value = undefined
}
audio.onended = stop

async function toggle(id: string, sound: Sound) {
  if (playing.value === id) return stop()
  URL.revokeObjectURL(made)
  audio.src = typeof sound === 'string' ? sound : (made = URL.createObjectURL(wav(sound)))
  playing.value = id
  await audio.play().catch(() => playing.value === id && stop())
}

export const usePlayer = () => ({ playing, toggle, stop })
