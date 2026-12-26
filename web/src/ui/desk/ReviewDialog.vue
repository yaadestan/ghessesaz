<script setup lang="ts">
import { Check, MousePointerClick, RefreshCw, Square, Timer, X } from '@lucide/vue'
import { nextTick, useTemplateRef, watch } from 'vue'
import type { Doubt } from '@/application/review'
import type { Flag } from '@/application/qualityReport'
import { plainText } from '@/domain/story/delivery'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import ProgressLine from '../components/ProgressLine.vue'
import RestChoice from '../components/RestChoice.vue'
import { fa } from '../digits'
import { useDesk } from '../stores/desk'
import { useProduction } from '../stores/production'
import { useReview } from '../stores/review'
import { useStory } from '../stores/story'

/** What should be listened to before the story goes out: one list, with what to do about each line beside it. */
const review = useReview()
const story = useStory()
const desk = useDesk()
const production = useProduction()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const REASONS: Record<Flag, string> = {
  misread: 'شاید کلمه‌ای را غلط خوانده',
  hiss: 'خش‌خش دارد',
  'too fast': 'خیلی تند است',
  'too slow': 'خیلی کند است',
  'pitch wanders': 'زیر و بم صدا یک‌دست نیست',
  'tone wanders': 'رنگ صدا وسط جمله عوض می‌شود',
  'unlike the calm clip': 'به صدای همیشگی این نقش نمی‌خورد',
  'question without its melody': 'سؤالش مثل جملهٔ خبری شنیده می‌شود',
  'no rest between sentences': 'بین دو جمله نفس نمی‌گیرد',
}
const reasonOf = ({ flags, take }: Doubt) => flags.map((flag) => (flag === 'misread' ? `شنیدم: «${take.heard}»` : REASONS[flag])).join('، ')

watch(() => review.open, async (open) => {
  await nextTick()
  if (open) dialog.value?.showModal()
  else dialog.value?.close()
})
function show({ segment }: Doubt) {
  review.open = false
  desk.pane = 'script'
  desk.choose(segment.lineIds[0], true)
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="review" @cancel.prevent="review.open = false" @click.self="review.open = false">
    <div v-if="review.open" class="inside">
      <header><h2 id="review">مرور قصه</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="review.open = false"><X :size="20" aria-hidden="true" /></button></header>

      <section>
        <h3>مکث و کشش</h3>
        <p class="quiet">برنامه از روی نقطه‌گذاری، لحن و خود کلمه‌ها می‌فهمد کجا باید مکث کند و کدام کلمه کشیده شود. چیزی دوباره ساخته نمی‌شود.</p>
        <RestChoice :model-value="story.project.rests ?? 'natural'" label="مکث در کل قصه" @update:model-value="$event && review.setRests($event)" />
        <template v-if="review.timing">
          <ProgressLine :share="review.timing.share" label="گوش دادن به صداهای قبلی" />
          <button type="button" class="stop" @click="review.stopTiming()"><Square :size="18" aria-hidden="true" />نگه دار</button>
        </template>
        <div v-else-if="review.old.length" class="notice">
          <p>{{ fa(review.old.length) }} تکه با نسخهٔ قبلی ساخته شده. برنامه باید یک بار به آن‌ها گوش بدهد تا جای مکث‌ها را پیدا کند.</p>
          <button type="button" class="primary" @click="review.time()"><Timer :size="18" aria-hidden="true" />مکث‌ها را هماهنگ کن</button>
        </div>
        <p v-if="review.error" class="warn" role="alert">{{ review.error }}</p>
      </section>

      <section>
        <h3>جمله‌هایی که بهتر است بشنوی <span v-if="review.found.length">({{ fa(review.found.length) }})</span></h3>
        <p v-if="review.looking && !review.found.length" role="status">دارم اندازه می‌گیرم…</p>
        <p v-else-if="!review.found.length" class="good"><Check :size="20" aria-hidden="true" />برنامه ایرادی پیدا نکرد. بازی و احساس را فقط گوش تو می‌فهمد؛ یک بار قصه را کامل بشنو.</p>
        <template v-else>
          <ul>
            <li v-for="doubt in review.found" :key="doubt.segment.id" :style="{ '--voice': inkOf(doubt.segment.speaker, story.characters) }">
              <PlayButton :id="`${doubt.segment.id}#${doubt.take.seed}`" :sound="() => story.heard(doubt.segment.id, doubt.take)" :label="`شنیدن حرف ${doubt.segment.speaker}`" />
              <div class="what"><p><b class="voice">{{ doubt.segment.speaker }}:</b> {{ plainText(doubt.segment.text) }}</p><p class="warn">{{ reasonOf(doubt) }}</p></div>
              <div class="acts">
                <button type="button" @click="review.accept(doubt)"><Check :size="18" aria-hidden="true" />خوب است</button>
                <button type="button" :disabled="production.waiting.has(doubt.segment.id) || production.working === doubt.segment.id" @click="production.again(doubt.segment)"><RefreshCw :size="18" aria-hidden="true" />{{ production.working === doubt.segment.id ? 'دارد ساخته می‌شود…' : production.waiting.has(doubt.segment.id) ? 'در نوبت' : 'دوباره بساز' }}</button>
                <button type="button" class="icon" aria-label="در متن نشانم بده" title="در متن نشانم بده" @click="show(doubt)"><MousePointerClick :size="18" aria-hidden="true" /></button>
              </div>
            </li>
          </ul>
          <button v-if="review.found.length > 1" type="button" :disabled="production.running" @click="production.remake(review.found.map(({ segment }) => segment))"><RefreshCw :size="18" aria-hidden="true" />همهٔ این‌ها را دوباره بساز</button>
        </template>
        <p v-if="production.error" class="warn" role="alert">{{ production.error }}</p>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(52rem, calc(100vw - 1.5rem)); max-block-size: calc(100dvh - 1.5rem); padding: 0; }
.inside { display: grid; gap: 1.5rem; padding: 1.25rem 1.5rem 1.5rem; }
header { display: flex; align-items: center; justify-content: space-between; }
section { display: grid; gap: 0.75rem; justify-items: start; min-inline-size: 0; }
section > .progress, ul { inline-size: 100%; }
li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; padding-block: 0.75rem; }
li + li { border-block-start: 1px solid var(--line); }
.what { flex: 1 1 16rem; min-inline-size: 0; }
.what .warn { font-size: 0.875rem; }
.acts { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.good { display: flex; align-items: center; gap: 0.5rem; }
.good svg { flex: none; color: var(--good); }
</style>
