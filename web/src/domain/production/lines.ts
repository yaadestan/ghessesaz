import { RATE } from '../audio/signal'
import { leadOf, type Backing, type Clip } from './timeline'

/** What is said and when, in seconds of the finished story. */
export const saidLines = (clips: readonly Clip[], backing: Backing) =>
  clips.flatMap(({ speaker, muted, label, start, sound }) => {
    const from = start / RATE + leadOf(backing)
    return speaker && !muted ? [{ speaker, text: label, from, to: from + sound.length / RATE }] : []
  })
