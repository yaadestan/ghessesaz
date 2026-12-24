<script setup lang="ts">
import { RATE, seconds } from '@/domain/audio/signal'
import { inkOf } from '../colours'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'

/** The whole story at once, however close the tracks are looked at. The frame is what the tracks show; it is dragged like a scroll bar. */
const props = defineProps<{ from: number; to: number }>()
const emit = defineEmits<{ look: [time: number] }>()
const sound = useSound()
const story = useStory()
const share = (time: number) => `${(100 * time) / Math.max(0.1, sound.length)}%`
const colour = (speaker?: string) => (speaker ? inkOf(speaker, story.characters) : 'var(--turquoise)')

function look(event: PointerEvent) {
  if (event.type === 'pointerdown') (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  else if (!event.buttons) return
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('look', ((event.clientX - box.left) / box.width) * sound.length - (props.to - props.from) / 2)
}
</script>

<template>
  <div class="overview" dir="ltr" aria-hidden="true" title="همهٔ قصه؛ بکش تا جای دیگرش را ببینی" @pointerdown="look" @pointermove="look">
    <i v-for="clip in sound.clips" :key="clip.id" :class="{ planned: clip.planned }" :style="{ left: share(sound.startOf(clip)), width: share(seconds(clip.sound)), '--of': colour(clip.speaker) }" />
    <i v-for="bed in sound.backing.beds" :key="bed.id" class="bed" :style="{ left: share(bed.start / RATE + sound.lead), width: share((bed.end - bed.start) / RATE) }" />
    <b :style="{ left: share(from), width: share(to - from) }" />
    <em :style="{ left: share(sound.at) }" />
  </div>
</template>

<style scoped>
.overview { position: relative; block-size: 1.5rem; margin-inline: 0.75rem; overflow: hidden; border-radius: 0.35rem; background: var(--field); cursor: grab; touch-action: none; }
.overview:active { cursor: grabbing; }
i { position: absolute; inset-block: 0.35rem 0.5rem; min-inline-size: 1px; border-radius: 2px; background: color-mix(in srgb, var(--of) 65%, var(--clip)); }
.planned { opacity: 0.35; }
.bed { inset-block: auto 0.15rem; block-size: 3px; background: var(--turquoise); box-shadow: none; }
b { position: absolute; inset-block: 0; border: 2px solid var(--accent); border-radius: 0.35rem; background: color-mix(in srgb, var(--text) 6%, transparent); }
em { position: absolute; inset-block: 0; inline-size: 2px; background: var(--pumpkin); }
</style>
