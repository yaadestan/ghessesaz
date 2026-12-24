import { Angry, Frown, Ghost, Laugh, MoonStar, PartyPopper, Smile } from '@lucide/vue'
import type { Component } from 'vue'
import type { Mood } from '@/domain/story/mood'

export const MOOD_ICONS: Record<Mood, Component> = {
  neutral: Smile,
  happy: Laugh,
  excited: PartyPopper,
  sad: Frown,
  afraid: Ghost,
  angry: Angry,
  soft: MoonStar,
}
