<script setup lang="ts">
import { AudioLines, Sparkles } from '@lucide/vue'
import { computed } from 'vue'
import { refusedWords } from '@/domain/casting/voiceBrief'
import { MOODS } from '@/domain/story/mood'
import { fa } from '../digits'
import { useCasting } from '../stores/casting'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import AccountCredit from './AccountCredit.vue'
import PlayButton from './PlayButton.vue'
import StudioKey from './StudioKey.vue'

/** ElevenLabs makes a voice for a character and acts its clips, one for each mood; Pokka speaks the story from them. */
const { character } = defineProps<{ character: string }>()
const story = useStory()
const casting = useCasting()
const production = useProduction()
const settings = useSettings()

const previews = computed(() => casting.previews[character] ?? [])
const hired = computed(() => Boolean(story.project.studioVoices[character]))
const refused = computed(() => refusedWords(casting.describe(character)))
const pending = computed(() => casting.pending(character))
</script>

<template>
  <section class="studio" aria-label="نمونه‌ها با ElevenLabs">
    <h3>نمونه‌ها با ElevenLabs</h3>
    <div v-if="production.paid" class="notice">
      <p>الان کل قصه با ElevenLabs ساخته می‌شود و نمونه‌ها به کار نمی‌روند.</p>
      <button type="button" @click="story.performBy('pokka')">فقط نمونه‌ها با ElevenLabs، حرف‌ها با Pokka</button>
    </div>
    <p v-else class="quiet">ElevenLabs فقط نمونهٔ هر لحن را بازی می‌کند. حرف‌های قصه را Pokka رایگان از روی همین نمونه‌ها می‌گوید. هر چه این‌جا ساخته شود، با نسخه‌های دیگرش، در کتابخانه می‌ماند.</p>
    <StudioKey v-if="!settings.elevenLabsKey.trim()" />
    <template v-else>
      <AccountCredit />
      <label>این صدا چه جور باشد؟ (انگلیسی بهتر است)<textarea dir="ltr" rows="4" :value="casting.describe(character)" @change="casting.descriptions[character] = ($event.target as HTMLTextAreaElement).value" /></label>
      <p v-if="refused.length" class="warn">ElevenLabs به احتمال زیاد این توصیف را به خاطر «{{ refused.join('، ') }}» نمی‌پذیرد. به جایش گویندهٔ بزرگسال را توصیف کن، مثلاً: <bdi dir="ltr">An Iranian woman in her twenties, an animation voice actress…</bdi></p>
      <button type="button" :class="{ primary: !hired && !previews.length }" :disabled="Boolean(casting.busy)" @click="casting.design(character)"><Sparkles :size="18" aria-hidden="true" />{{ hired || previews.length ? 'سه صدای دیگر پیشنهاد بده' : 'سه صدا پیشنهاد بده' }}</button>
      <p v-if="previews.length" class="quiet">هر صدا این لحن‌ها را پشت سر هم می‌گوید: {{ previews[0]!.lines.map(({ mood }) => MOODS[mood]).join('، ') }}. هر کدام را انتخاب کنی، نمونه‌ها از همان جدا می‌شوند و هزینهٔ دیگری ندارد.</p>
      <ul v-if="previews.length" aria-label="صداهای پیشنهادی">
        <li v-for="(preview, i) in previews" :key="preview.id">
          <PlayButton :id="preview.id" :sound="preview.audio" :label="`شنیدن پیشنهاد ${fa(i + 1)}`" /><span>صدای {{ fa(i + 1) }}</span>
          <button type="button" :disabled="Boolean(casting.busy)" @click="casting.choose(character, preview)">این خوب است</button>
        </li>
      </ul>
      <button v-if="hired && pending.length" type="button" class="primary" :disabled="Boolean(casting.busy)" @click="casting.recordPending(character)"><AudioLines :size="18" aria-hidden="true" />{{ fa(pending.length) }} لحن مانده را با همین صدا بساز</button>
      <p v-else-if="hired" class="fine">همهٔ لحن‌های این نقش نمونه دارند. گوش بده و هر کدام خوب نبود، همان را دوباره بساز.</p>
    </template>
    <p v-if="casting.note" role="note">{{ casting.note }}</p>
    <p v-if="casting.busy" role="status">{{ casting.busy }}…</p>
    <p v-if="casting.error" class="warn" role="alert">{{ casting.error }}</p>
  </section>
</template>

<style scoped>
.studio { display: grid; justify-items: start; gap: 0.75rem; padding-block-start: 1rem; border-block-start: 1px solid var(--line); }
label { display: grid; gap: 0.25rem; inline-size: 100%; }
ul { inline-size: 100%; }
li { display: flex; align-items: center; gap: 0.6rem; padding-block: 0.35rem; }
li button:last-child { margin-inline-start: auto; }
.fine { color: var(--good); }
</style>
