import { ref, shallowRef } from 'vue'
import type { Samples } from '@/domain/audio/signal'
import { wav } from '@/infrastructure/audio/codec'

/** One sound at a time in the whole page: samples of the program's own, or the address of a file. */
export type Sound = Samples | string

const audio = new Audio()
const playing = shallowRef<string>()
/** Seconds since the start of what is playing. */
const time = ref(0)
let made = ''

function stop() {
  audio.pause()
  playing.value = undefined
}
audio.onended = stop

function follow() {
  time.value = audio.currentTime
  if (playing.value) requestAnimationFrame(follow)
}

async function play(id: string, sound: Sound, from = 0) {
  URL.revokeObjectURL(made)
  audio.src = typeof sound === 'string' ? sound : (made = URL.createObjectURL(wav(sound)))
  audio.currentTime = from
  playing.value = id
  follow()
  await audio.play().catch(() => playing.value === id && stop())
}

const toggle = (id: string, sound: Sound) => (playing.value === id ? stop() : play(id, sound))

export const usePlayer = () => ({ playing, time, play, toggle, stop })
