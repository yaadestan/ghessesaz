<script setup lang="ts">
import { Sparkles, X } from '@lucide/vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { REASONS } from '@/domain/production/improve'
import { plainText } from '@/domain/story/delivery'
import { inkOf } from '../colours'
import { fa } from '../digits'
import { keepEnter } from '../enter'
import { useImprove } from '../stores/improve'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import AccountCredit from './AccountCredit.vue'
import PlayButton from './PlayButton.vue'
import StudioKey from './StudioKey.vue'

/** Lines of a Pokka story that are worth having ElevenLabs act: why, what each costs, and one button for all that are ticked. */
const improve = useImprove()
const settings = useSettings()
const story = useStory()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const allowed = ref(false)
const ready = computed(() => Boolean(settings.elevenLabsKey.trim() && improve.chosen.length && !improve.overBudget && !improve.busy && (!improve.copied.length || allowed.value)))

watch(() => improve.open, async (open) => {
  if (!open) return dialog.value?.close()
  allowed.value = false
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="improve" @cancel.prevent="improve.close()">
    <form v-if="improve.open" @submit.prevent="improve.run()" @keydown.enter="keepEnter">
      <header><h2 id="improve">بهتر کردن با ElevenLabs</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="improve.close()"><X :size="20" aria-hidden="true" /></button></header>
      <p class="quiet">قصه را Pokka رایگان می‌گوید. فقط جمله‌هایی که تیک دارند را ElevenLabs با همان صدای نقش بازی می‌کند؛ برداشتش کنار برداشت‌های Pokka می‌ماند و با «برگرداندن» (Ctrl+Z) به قبلی برمی‌گردی.</p>
      <StudioKey v-if="!settings.elevenLabsKey.trim()" />
      <AccountCredit v-else />

      <ul v-if="improve.rows.length" aria-label="جمله‌ها">
        <li v-for="{ id, segment, cost, reason } in improve.rows" :key="id" :style="{ '--voice': inkOf(segment.speaker, story.characters) }">
          <label>
            <input type="checkbox" :checked="improve.ticked.has(id)" :disabled="Boolean(improve.busy)" @change="improve.toggle(id)" />
            <span class="what"><b class="voice">{{ segment.speaker }}</b> {{ plainText(segment.text) }}<small class="quiet">{{ reason ? REASONS[reason] : 'انتخاب تو' }}؛ {{ fa(cost) }} واحد</small></span>
          </label>
          <PlayButton v-if="story.chosen.get(id)" :id="`${id}#${story.chosen.get(id)!.seed}`" :sound="() => story.heard(id, story.chosen.get(id)!)" label="شنیدن صدای الان" />
        </li>
      </ul>
      <p v-else-if="!improve.done.length" class="fine">جمله‌ای که به پول دادن بیرزد پیدا نشد. هر جمله‌ای را خودت خواستی، از منوی همان جمله «با ElevenLabs» را بزن. (اول باید صدایش با Pokka ساخته شده باشد تا بررسی شود.)</p>

      <button v-if="improve.asked?.length !== story.segments.length" type="button" class="all" :disabled="Boolean(improve.busy)" @click="improve.show(story.segments)">همهٔ جمله‌ها را نشان بده تا خودم انتخاب کنم</button>

      <ul v-if="improve.done.length" aria-label="ساخته‌شده‌ها">
        <li v-for="{ segment, take } in improve.done" :key="`${segment.id}#${take.seed}`" class="made">
          <PlayButton :id="`${segment.id}#${take.seed}`" :sound="() => story.heard(segment.id, take)" label="شنیدن برداشت تازه" />
          <span class="what">{{ plainText(segment.text) }}<small :class="improve.isSound(take) ? 'fine' : 'warn'">{{ improve.isSound(take) ? 'ساخته و انتخاب شد' : `شاید غلط؛ شنیدم: «${take.heard}». گوش بده.` }}</small></span>
        </li>
      </ul>

      <label v-if="improve.copied.length" class="allowed"><input v-model="allowed" type="checkbox" /> صدای {{ improve.copied.join('، ') }} صدای خودم است، یا صاحبش اجازه داده کپی شود.</label>
      <label v-if="improve.chosen.length > 1" class="allowed"><input v-model="improve.together" type="checkbox" :disabled="Boolean(improve.busy)" /> جمله‌های پشت سر هم مثل یک گفت‌وگو گفته شوند (واکنش‌ها طبیعی‌تر؛ قیمت همان است)</label>
      <label class="budget">سقف خرج این بار (واحد اعتبار)<input v-model.number="improve.budget.credits" type="number" min="0" step="100" inputmode="numeric" dir="ltr" @change="improve.tick()" /></label>
      <p v-if="improve.overBudget" class="warn" role="alert">جمع تیک‌خورده‌ها از سقف بیشتر است. چند تا را بردار یا سقف را بالا ببر.</p>
      <p v-if="improve.busy" role="status">{{ improve.busy }}…</p>
      <p v-if="improve.error" class="warn" role="alert">{{ improve.error }}</p>
      <div class="actions">
        <button type="submit" class="primary" :disabled="!ready"><Sparkles :size="18" aria-hidden="true" />{{ fa(improve.chosen.length) }} جمله را بساز (حدود {{ fa(improve.total) }} واحد)</button>
        <button type="button" @click="improve.close()">بستن</button>
      </div>
      <p class="quiet">قیمت هر جمله به اندازهٔ حرف‌های آن است. هیچ جمله‌ای خودبه‌خود دوباره ساخته نمی‌شود. اگر صدای نقش باید کپی شود، کپی اعتبار نمی‌گیرد ولی یک جای صدا در حسابت پر می‌کند و پلن پولی می‌خواهد.</p>
    </form>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(42rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 1rem); padding: 1rem 1.25rem 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.9rem; }
header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
h2 { font-size: 1.4rem; }
.icon { inline-size: 2.75rem; min-block-size: 2.75rem; }
li { display: flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.5rem; border-radius: 0.6rem; }
li + li { border-block-start: 1px solid var(--line); }
li label { flex: 1; min-inline-size: 0; display: flex; align-items: center; gap: 0.75rem; min-block-size: 2.75rem; cursor: pointer; }
input[type='checkbox'] { flex: none; inline-size: 1.3rem; min-block-size: 1.3rem; }
.what { display: grid; min-inline-size: 0; line-height: 1.7; }
.made .what { flex: 1; }
.allowed { display: flex; align-items: center; gap: 0.5rem; min-block-size: 2.75rem; }
.all { justify-self: start; min-block-size: 2.75rem; }
.budget { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; font-weight: 800; }
.budget input { inline-size: 8rem; min-block-size: 2.75rem; font-weight: 400; }
.actions button { min-block-size: 2.75rem; }
.fine { color: var(--good); }
</style>
