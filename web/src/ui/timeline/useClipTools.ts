import { computed } from 'vue'
import { moved } from '@/domain/production/overlap'
import { SHORTEST } from '@/domain/production/timeline'
import { useSoundTools } from '../editor/useSoundTools'
import { useDesk } from '../stores/desk'
import { useSound } from '../stores/sound'
import { useStudio } from '../stores/studio'

/** What can be done to the chosen clip, by times of the story: its place, and what `useSoundTools` does to its sound. The strip, the menu and the keys all use these. */
export function useClipTools() {
  const desk = useDesk()
  const sound = useSound()
  const studio = useStudio()
  const clip = computed(() => sound.clips.find(({ id }) => id === desk.clipId))
  const tools = useSoundTools(() => (clip.value?.planned ? undefined : clip.value?.id))
  const start = computed(() => (clip.value ? sound.startOf(clip.value) : 0))
  const usable = computed(() => Boolean(tools.sound.value))
  /** The marked stretch of the story, as far as it is in the clip. */
  const marked = computed(() => {
    if (!sound.loop || !usable.value) return undefined
    const [from, to] = [Math.max(0, sound.loop.from - start.value), Math.min(tools.length.value, sound.loop.to - start.value)]
    return to - from > 0.03 && to - from < tools.length.value - SHORTEST ? { from, to } : undefined
  })

  /** To the start of the clip before or after the needle. */
  function hop(by: -1 | 1) {
    const starts = sound.clips.map((one) => ({ id: one.id, time: sound.startOf(one) }))
    const next = by > 0 ? starts.find(({ time }) => time > sound.at + 0.05) : starts.findLast(({ time }) => time < sound.at - 0.3)
    if (!next) return sound.goTo(by > 0 ? sound.length : 0)
    sound.goTo(next.time)
    desk.chooseClip(next.id)
  }

  return {
    ...tools, clip, usable, marked, hop,
    /** Whether a time of the story is in the clip, with something on both sides of it. */
    has: (time: number) => usable.value && tools.inside(time - start.value),
    gap: (seconds: number) => clip.value && studio.place(clip.value, { overlap: undefined, gap: Math.round(Math.max(0, seconds) * 100) / 100 }),
    /** Earlier or later; earlier than right after the one before it, it goes over that. */
    move: (by: number) => clip.value && studio.place(clip.value, moved(clip.value, by)),
    repeat: () => usable.value && sound.repeat({ from: start.value, to: start.value + tools.length.value }),
    silenceAt: (time: number) => tools.silenceAt(time - start.value),
    takeOut: () => marked.value && tools.takeOut(marked.value.from, marked.value.to),
    cutBefore: (time: number) => tools.cutBefore(time - start.value),
    cutAfter: (time: number) => tools.cutAfter(time - start.value),
  }
}
