import { Download, Drama, Hammer, KeyRound, ListChecks, SearchCheck, WandSparkles } from '@lucide/vue'
import { computed, type Component } from 'vue'
import { fa } from '../digits'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useReview } from '../stores/review'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useTroupe } from '../stores/troupe'

export const STAGES = ['نقش‌ها', 'صداها', 'ساخت', 'خروجی'] as const

interface NextStep {
  /** The number of its stage. */
  stage: number
  says: string
  action: string
  icon: Component
  run(): unknown
  /** Another good way from here. */
  other?: { action: string; title: string; icon: Component; run(): unknown }
}

/** The one thing that brings the story further now, so that nobody has to know the way. */
export function useNextStep() {
  const story = useStory()
  const desk = useDesk()
  const production = useProduction()
  const sound = useSound()
  const troupe = useTroupe()
  const review = useReview()

  const alone = computed(() => (production.paid ? undefined : { other: { action: 'همه را خودت بساز', title: 'حدس‌ها را درست بگیر، به هر نقش صدای آماده بده و کل قصه را بساز', icon: WandSparkles, run: production.finishAlone } }))
  return computed<NextStep | undefined>(() => {
    if (!story.segments.length) return undefined
    if (story.guesses) return { stage: 0, says: `گویندهٔ ${fa(story.guesses)} جمله را حدس زدم. درست است؟`, action: 'نشانم بده', icon: SearchCheck, run: desk.nextGuess, ...alone.value }
    if (production.paid && production.missing) return { stage: 1, says: 'برای ساختن با ElevenLabs کلیدش لازم است.', action: 'کلید را وارد کن', icon: KeyRound, run: () => desk.show('maker') }
    if (!production.paid && story.silentCharacters.length)
      return { stage: 1, says: `${story.silentCharacters.join('، ')} هنوز صدا ندارد.`, action: 'صدای آماده بده', icon: Drama, run: troupe.castReady, ...alone.value }
    const left = production.remaining.length
    if (left) return { stage: 2, says: production.share ? `${fa(left)} تکه مانده است.` : 'همه‌چیز آماده است.', action: production.share ? 'بقیه را بساز' : 'قصه را بساز', icon: Hammer, run: production.makeStory }
    return { stage: 3, says: 'قصه آماده است! گوش بده و هر جا خواستی درستش کن.', action: 'دانلود MP3', icon: Download, run: () => sound.save('mp3'), other: { action: 'مرور', title: 'جمله‌هایی که بهتر است بشنوی (V)', icon: ListChecks, run: () => (review.open = true) } }
  })
}
