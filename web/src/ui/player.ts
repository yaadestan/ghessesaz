import { ref, shallowRef } from 'vue'
import { RATE, type Samples } from '@/domain/audio/signal'
import { lengthOf, type Backing, type Clip } from '@/domain/production/timeline'
import { wav } from '@/infrastructure/audio/codec'
import { StoryPlayer } from '@/infrastructure/audio/storyPlayer'
import { wake } from '@/infrastructure/audio/wake'

/** One sound at a time in the whole page: samples of the program's own, or the address of a file. */
export type Sound = Samples | string
/** What is `playing` while the whole story is heard. */
export const STORY = 'story'
const SLOWLY = 0.6

const audio = new Audio()
const story = new StoryPlayer()
const playing = shallowRef<string>()
/** Seconds since the start of what is playing. */
const time = ref(0)
/** The loudness of the story now, in dB. */
const level = ref(-Infinity)
let made = ''
let ended = () => {}
let storyLength = 0
/** Counts what was started or stopped, so that a sound that waited for the loudspeaker knows whether it is still wanted. */
let turn = 0

function stop() {
  turn++
  audio.pause()
  story.stop()
  playing.value = undefined
  level.value = -Infinity
}
audio.onended = () => ended()

function follow() {
  if (!playing.value) return
  time.value = playing.value === STORY ? story.time : audio.currentTime
  if (playing.value === STORY) {
    level.value = story.level()
    if (time.value >= storyLength) return stop()
  }
  requestAnimationFrame(follow)
}
function begin(id: string) {
  const idle = !playing.value
  playing.value = id
  if (idle) follow()
}

async function start(id: string, sound: Sound, rate: number) {
  story.stop()
  URL.revokeObjectURL(made)
  audio.src = typeof sound === 'string' ? sound : (made = URL.createObjectURL(wav(sound)))
  audio.playbackRate = rate // the pitch stays
  begin(id)
  const mine = ++turn
  await wake()
  if (mine !== turn) return
  await audio.play().catch(() => playing.value === id && stop())
}
function play(id: string, sound: Sound) {
  ended = stop
  return start(id, sound, 1)
}
/** Once as it is and once slowly: a single word is over before one has listened. */
function playTwice(id: string, sound: Sound) {
  ended = () => {
    ended = stop
    void start(id, sound, SLOWLY)
  }
  return start(id, sound, 1)
}
async function playStory(clips: readonly Clip[], backing: Backing, from = 0) {
  audio.pause()
  storyLength = lengthOf(clips, backing) / RATE
  time.value = from
  const mine = ++turn
  await wake()
  if (mine !== turn) return
  await story.play(clips, backing, from)
  begin(STORY)
}

const toggle = (id: string, sound: Sound, twice = false) => (playing.value === id ? stop() : (twice ? playTwice : play)(id, sound))

export const usePlayer = () => ({ playing, time, level, play, playTwice, playStory, toggle, stop })
