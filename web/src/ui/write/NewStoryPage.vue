<script setup lang="ts">
import { ArrowLeft, ArrowRight, BookOpenText, CircleCheck, ExternalLink, Hammer, Lightbulb, RotateCcw, SearchCheck, Sparkles, Square, Theater, Undo2 } from '@lucide/vue'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { DEFAULT_WISHES, LONGEST, partsOf, PRESETS, WORDS_A_MINUTE, type PromptWishes } from '@/domain/story/promptWishes'
import { scriptPrompt } from '@/domain/story/scriptPrompt'
import { repairScript } from '@/domain/story/scriptRepair'
import { correctionPrompt, reviewScript } from '@/domain/story/scriptReview'
import { EDIT_PROMPT } from '@/domain/story/storyCheck'
import CopyButton from '../components/CopyButton.vue'
import WishesForm from '../components/WishesForm.vue'
import { fa } from '../digits'
import { stored } from '../stored'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import ChoiceRow from './ChoiceRow.vue'
import { useWriter } from './useWriter'
import WriterChoice from './WriterChoice.vue'
import MakeStep from './MakeStep.vue'
import SourceEditor from './SourceEditor.vue'

/** From an idea or a finished story to the studio, one question at a time. What was written stays when the page is closed. */
const props = defineProps<{ from: PromptWishes['task'] }>()
const emit = defineEmits<{ done: []; home: [] }>()
const story = useStory()
const wishes = stored<PromptWishes>('ghessesaz-prompt', DEFAULT_WISHES)
const draft = stored('ghessesaz-draft', { idea: '', text: '', answer: '' })
wishes.value.task = props.from

const isIdea = computed(() => wishes.value.task === 'write')
const written = computed({ get: () => (isIdea.value ? draft.value.idea : draft.value.text), set: (text) => (draft.value[isIdea.value ? 'idea' : 'text'] = text) })
const prompt = computed(() => scriptPrompt(written.value, wishes.value))
async function writeHere() {
  if (await write()) await go(4)
}
/** The answer stays as it was pasted; the studio gets the repaired one, unless the user does not want that. */
const repairs = ref(true)
const repair = computed(() => repairScript(draft.value.answer, wishes.value))
const answer = computed(() => (repairs.value ? repair.value.script : draft.value.answer))
const flaws = computed(() => (answer.value.trim() ? [...(holes.value ?? []), ...reviewScript(answer.value, wishes.value)] : []))
const settings = useSettings()
const { working, problem, before, words, write, correct, check, holes, goBack, stop } = useWriter(written, wishes, computed({ get: () => draft.value.answer, set: (text) => (draft.value.answer = text) }))
const parts = computed(() => partsOf(wishes.value))

const steps = computed(() => [isIdea.value ? 'ایده' : 'داستان', 'برای چه کسی', 'شکل برنامه', 'دستیار می‌نویسد', 'بازبینی', 'ساخت صدا'])
const step = ref(0)
const MAKING = 5
const top = useTemplateRef<HTMLElement>('top')
async function go(to: number) {
  step.value = to
  await nextTick()
  top.value?.focus()
  scrollTo({ top: 0 })
}

/** The script becomes a story; it is made here, or opened in the studio. */
async function finish(source: string, byAssistant: boolean, makeHere = false) {
  // What was written stays here when the story on the desk could not be saved.
  if (!(await story.begin(source))) return
  if (byAssistant) await story.performBy(wishes.value.performer)
  draft.value = { idea: '', text: '', answer: '' }
  if (makeHere) return go(MAKING)
  emit('done')
}

const EXAMPLES = ['یه جوجه‌تیغی که می‌ترسه کسی بغلش نکنه', 'دختری که سایه‌اش قهر می‌کنه و می‌ره', 'دو تا رفتگر شب که یه چمدون عجیب پیدا می‌کنن', 'گربه‌ای که فکر می‌کنه شیر جنگله']
const LENGTHS = [undefined, 3, 5, 10, 15, 20, 30, 45] as const
const own = ref(Boolean(wishes.value.minutes && !(LENGTHS as readonly (number | undefined)[]).includes(wishes.value.minutes)))
const length = computed<number | undefined>({
  get: () => (own.value ? -1 : wishes.value.minutes),
  set(minutes) {
    own.value = minutes === -1
    wishes.value.minutes = own.value ? (wishes.value.minutes ?? 12) : minutes
  },
})
const isPreset = (preset: Partial<PromptWishes>) => Object.entries(preset).every(([key, value]) => wishes.value[key as keyof PromptWishes] === value)
const ASSISTANTS = [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new'], ['Gemini', 'https://gemini.google.com/app']] as const
</script>

<template>
  <div class="page">
    <ol class="way" aria-label="قدم‌ها">
      <li v-for="(name, i) in steps" :key="name"><button type="button" :disabled="step === MAKING ? i !== MAKING : i > step && !(written.trim() && i <= 3)" :aria-current="i === step ? 'step' : undefined" @click="go(i)"><span>{{ fa(i + 1) }}</span>{{ name }}</button></li>
    </ol>

    <section :key="step" class="panel">
      <template v-if="step === 0">
        <h1 ref="top" tabindex="-1">{{ isIdea ? 'ایده‌ات چیست؟' : 'داستانت را این‌جا بگذار' }}</h1>
        <div class="kind" role="group" aria-label="چه داری؟">
          <button type="button" class="choice" :aria-pressed="isIdea" @click="wishes.task = 'write'"><Lightbulb :size="20" aria-hidden="true" />فقط ایده دارم</button>
          <button type="button" class="choice" :aria-pressed="!isIdea" @click="wishes.task = 'adapt'"><BookOpenText :size="20" aria-hidden="true" />داستانم نوشته شده</button>
        </div>
        <template v-if="isIdea">
          <p>یک جمله هم بس است. هر چه از آدم‌ها، ماجرا یا پایانش می‌دانی بنویس؛ بقیه را دستیار هوشمند می‌سازد.</p>
          <textarea v-model="draft.idea" rows="5" aria-label="ایدهٔ قصه" placeholder="مثلاً: یه جوجه‌تیغی که می‌ترسه کسی بغلش نکنه…" autofocus />
          <div class="examples"><span class="quiet">ایده نداری؟</span><button v-for="example in EXAMPLES" :key="example" type="button" @click="draft.idea = example">{{ example }}</button></div>
          <div class="actions"><button type="button" class="primary forward" :disabled="!written.trim()" @click="go(1)">ادامه<ArrowLeft :size="20" aria-hidden="true" /></button></div>
        </template>
        <template v-else>
          <p>متن ساده هم خوب است: از «گرگ با عصبانیت گفت: «وایسا!»» برنامه خودش می‌فهمد چه کسی، با چه لحنی حرف می‌زند.</p>
          <SourceEditor v-model="draft.text" label="متن داستان" placeholder="یکی بود، یکی نبود…&#10;&#10;گرگ با عصبانیت گفت: «وایسا ببینم!»" />
          <div class="ways">
            <button type="button" class="primary" :disabled="!written.trim()" @click="finish(draft.text, false)"><Theater :size="20" aria-hidden="true" />همین را در استودیو باز کن</button>
            <button type="button" :disabled="!written.trim()" @click="finish(draft.text, false, true)"><Hammer :size="20" aria-hidden="true" />همین‌جا صداهایش را بساز</button>
            <button type="button" :disabled="!written.trim()" @click="go(1)">اول دستیار هوشمند نمایشش کند<ArrowLeft :size="20" aria-hidden="true" /></button>
          </div>
          <p class="quiet">دستیار گفت‌وگوها را زنده‌تر می‌کند و راوی، شروع، پایان و صداهای صحنه اضافه می‌کند.</p>
        </template>
      </template>

      <template v-else-if="step === 1">
        <h1 ref="top" tabindex="-1">برای چه کسی و با چه حالی؟</h1>
        <fieldset class="presets"><legend>قالب آماده</legend><div><button v-for="{ name, wishes: preset } in PRESETS" :key="name" type="button" class="choice" :aria-pressed="isPreset(preset)" @click="(own = false), Object.assign(wishes, preset)">{{ name }}</button></div></fieldset>
        <ChoiceRow v-model="wishes.age" title="شنونده" :choices="[['small', '۳ تا ۵ سال'], ['young', '۵ تا ۸ سال'], ['older', '۸ تا ۱۲ سال'], ['teen', 'نوجوان'], ['youth', 'جوان'], ['adult', 'بزرگسال'], ['family', 'همهٔ خانواده']]" />
        <ChoiceRow v-model="wishes.tone" title="حال و هوا" :choices="[['playful', 'صمیمی و شاد'], ['bedtime', 'آرام، برای خواب'], ['adventure', 'پرهیجان'], ['comic', 'طنز'], ['mystery', 'معمایی'], ['scary', 'ترسناک'], ['tender', 'احساسی'], ['epic', 'حماسی'], ['custom', 'خودم می‌گویم…']]" />
        <input v-if="wishes.tone === 'custom'" v-model="wishes.toneWish" aria-label="حال و هوا چطور باشد" placeholder="مثلاً: طنز، با راوی پیرمردی که همه‌چیز را اغراق می‌کند" />
        <ChoiceRow v-model="length" title="طول" :choices="[...LENGTHS.map((n) => [n, n ? `${fa(n)} دقیقه` : 'هر قدر لازم است'] as const), [-1, 'خودم می‌گویم…'] as const]">
          <label v-if="own"><input v-model.number="wishes.minutes" type="number" inputmode="numeric" min="1" :max="LONGEST" aria-label="چند دقیقه" /> دقیقه</label>
        </ChoiceRow>
        <ChoiceRow v-if="isIdea" v-model="wishes.ending" title="پایان" :choices="[['happy', 'خوش'], ['surprise', 'غافلگیرکننده'], ['open', 'باز، با یک انتخاب'], ['bitter', 'تلخ و شیرین']]" />
        <ChoiceRow v-else v-model="wishes.fidelity" title="وفاداری به داستانت" :choices="[['close', 'همان داستان، بی‌تغییر'], ['free', 'آزاد؛ برای نمایش بهترش کند']]" />
      </template>

      <template v-else-if="step === 2">
        <h1 ref="top" tabindex="-1">برنامه چه شکلی باشد؟</h1>
        <p>همین حالا هم خوب است. اگر چیزی را نمی‌خواهی عوض کنی، ادامه بده.</p>
        <ChoiceRow v-model="wishes.performer" title="چه کسی صداها را می‌سازد؟" :choices="[['pokka', 'Pokka، رایگان'], ['elevenlabs', 'ElevenLabs v4، با تگ‌های بازی و کلید خودت']]" />
        <WishesForm v-model="wishes" />
        <button type="button" class="bare" @click="wishes = { ...DEFAULT_WISHES, task: wishes.task, minutes: undefined }"><RotateCcw :size="18" aria-hidden="true" />همه مثل اول</button>
      </template>

      <template v-else-if="step === 3">
        <h1 ref="top" tabindex="-1">حالا بده دستیار بنویسد</h1>
        <section class="here" aria-labelledby="here">
          <h2 id="here">همین‌جا، با کلید خودت</h2>
          <WriterChoice v-if="!working" />
          <div v-else class="live">
            <p role="status">{{ words ? `${fa(words)} کلمه نوشته شده${wishes.minutes ? ` از حدود ${fa(wishes.minutes * WORDS_A_MINUTE)}` : ''}…` : 'دستیار دارد فکر می‌کند…' }}</p>
            <pre v-if="draft.answer">{{ draft.answer.slice(-500) }}</pre>
          </div>
          <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
          <div class="actions">
            <button v-if="working" type="button" @click="stop"><Square :size="18" aria-hidden="true" />نگه دار</button>
            <button v-else type="button" class="primary" :disabled="!settings.assistant || !written.trim()" @click="writeHere"><Sparkles :size="20" aria-hidden="true" />قصه را بنویس</button>
          </div>
        </section>
        <h2>یا بیرون از برنامه، بدون کلید</h2>
        <ol class="todo">
          <li>
            <p>درخواست آماده را کپی کن. {{ isIdea ? 'ایده‌ات' : 'داستانت' }} و همهٔ انتخاب‌هایت داخلش است.</p>
            <CopyButton class="primary" :text="prompt" label="کپی درخواست" />
            <details><summary>ببینم چه نوشته</summary><pre dir="ltr" tabindex="0">{{ prompt }}</pre></details>
          </li>
          <li>
            <p>یکی از این‌ها را باز کن، درخواست را بچسبان و بفرست.</p>
            <div class="actions"><a v-for="[name, address] in ASSISTANTS" :key="name" class="button" :href="address" target="_blank" rel="noopener">{{ name }}<ExternalLink :size="16" aria-hidden="true" /></a></div>
            <p v-if="parts > 1" class="notice">فیلم‌نامه بلند است و در {{ fa(parts) }} بخش می‌آید. بعد از هر بخش بنویس «ادامه» و همه را پشت سر هم کپی کن.</p>
          </li>
          <li><p>جوابش را کپی کن و برگرد این‌جا.</p></li>
        </ol>
      </template>

      <MakeStep v-else-if="step === MAKING" @done="emit('done')" />

      <template v-else>
        <h1 ref="top" tabindex="-1">{{ parts > 1 ? 'همهٔ بخش‌های جواب را بچسبان' : 'جواب را بچسبان' }}</h1>
        <SourceEditor v-model="draft.answer" label="جواب دستیار" placeholder="راوی: یکی بود، یکی نبود…" />
        <div v-if="repair.changes.length" class="repair">
          <label><input v-model="repairs" type="checkbox" />این‌ها را خودکار درست کن</label>
          <ul><li v-for="change in repair.changes" :key="change">{{ change }}</li></ul>
        </div>
        <template v-if="flaws.length">
          <div class="notice" role="status">
            <strong>{{ repairs && repair.changes.length ? 'این‌ها کار نویسنده است. اگر برایت مهم نیست، همین‌طور باز کن:' : 'این‌ها با چیزی که خواستی نمی‌خواند:' }}</strong>
            <ul><li v-for="flaw in flaws" :key="flaw.request">{{ flaw.text }}</li></ul>
            <p v-if="working === 'correcting'" role="status">دستیار دارد درستش می‌کند… {{ words ? `${fa(words)} کلمه` : '' }}</p>
            <div class="actions">
              <button v-if="working === 'correcting'" type="button" @click="stop"><Square :size="18" aria-hidden="true" />نگه دار</button>
              <button v-else-if="settings.assistant" type="button" :disabled="Boolean(working)" @click="correct(answer, flaws)"><Sparkles :size="18" aria-hidden="true" />بده دستیار درست کند</button>
              <CopyButton :text="correctionPrompt(flaws)" label="کپی درخواست اصلاح" />
            </div>
          </div>
        </template>
        <div v-if="draft.answer.trim() && !holes" class="notice">
          <p>شکاف داستان، حساب‌های غلط و چیزهای جاافتاده را قالب نشان نمی‌دهد. پیش از ساختن صدا، بده دستیار یک بار مثل ویراستار بخواندش.</p>
          <p v-if="working === 'checking'" role="status">دستیار دارد داستان را خط به خط می‌خواند…</p>
          <div class="actions">
            <button v-if="working === 'checking'" type="button" @click="stop"><Square :size="18" aria-hidden="true" />نگه دار</button>
            <button v-else-if="settings.assistant" type="button" :disabled="Boolean(working)" @click="check(answer)"><SearchCheck :size="18" aria-hidden="true" />داستان را بررسی کن</button>
            <CopyButton :text="EDIT_PROMPT" label="کپی درخواست بررسی" />
          </div>
        </div>
        <p v-else-if="holes && !holes.length" class="fine" role="status"><CircleCheck :size="20" aria-hidden="true" />دستیار ایرادی در داستان پیدا نکرد.</p>
        <p v-if="problem" class="warn" role="alert">{{ problem }}</p>
        <div v-if="before && !working" class="actions"><button type="button" class="bare" @click="goBack"><Undo2 :size="18" aria-hidden="true" />برگرد به متن قبلی</button></div>
        <p v-if="!flaws.length && draft.answer.trim()" class="fine" role="status"><CircleCheck :size="20" aria-hidden="true" />قالب، لحن‌ها و طولش درست است.</p>
        <div class="actions">
          <button type="button" :class="{ primary: !flaws.length }" :disabled="!draft.answer.trim() || Boolean(working)" @click="finish(answer, true, true)"><Hammer :size="20" aria-hidden="true" />{{ flaws.length ? 'با همین‌ها صداها را بساز' : 'صداها را همین‌جا بساز' }}</button>
          <button type="button" :disabled="!draft.answer.trim() || Boolean(working)" @click="finish(answer, true)"><Theater :size="20" aria-hidden="true" />{{ flaws.length ? 'با همین‌ها باز کن در استودیو' : 'باز کن در استودیو' }}</button>
        </div>
      </template>

      <div v-if="step && step !== MAKING" class="actions foot">
        <button type="button" class="bare" @click="go(step - 1)"><ArrowRight :size="20" aria-hidden="true" />قبلی</button>
        <button v-if="step < 4" type="button" class="forward" :class="{ primary: step < 3 }" @click="go(step + 1)">{{ step === 3 ? 'جواب را گرفتم' : 'ادامه' }}<ArrowLeft :size="20" aria-hidden="true" /></button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.forward { margin-inline-start: auto; }
.page { max-inline-size: 58rem; }
.way { display: flex; flex-wrap: wrap; gap: 0.25rem 0.5rem; }
.way button { border: 0; background: none; padding-inline: 0.5rem; color: var(--quiet); }
.way span { display: grid; place-items: center; inline-size: 1.7rem; block-size: 1.7rem; border-radius: 50%; background: var(--line); color: var(--text); font-weight: 800; line-height: 1; }
.way [aria-current] { color: var(--text); font-weight: 800; opacity: 1; }
.way [aria-current] span { background: var(--pumpkin); color: var(--ink); }
.panel { display: grid; gap: 1.25rem; padding: clamp(1rem, 4vw, 2.25rem); }
h1 { font-size: clamp(1.6rem, 4vw, 2.2rem); }
h1:focus { outline: none; }
.kind, .ways { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 0.75rem; }
.kind button { min-block-size: 3.5rem; font-size: 1.0625rem; }
.ways button { min-block-size: 3.25rem; }
textarea { font-size: 1.125rem; line-height: 2; }
.examples { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
.examples button { min-block-size: 2.1rem; font-size: 0.875rem; }
.presets { border: 0; }
.presets div { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-block-start: 0.4rem; }
input[type='number'] { inline-size: 5rem; }
.here { display: grid; gap: 1rem; padding: 1rem 1.25rem; border: 1.5px solid var(--line); border-radius: 0.75rem; background: var(--ground); }
.live { display: grid; gap: 0.5rem; }
.live pre { background: var(--surface); }
.todo { display: grid; gap: 1.5rem; padding-inline-start: 1.75rem; list-style: persian; }
.todo li::marker { font: 1.5rem 'Lalezar', sans-serif; color: var(--accent); }
.todo li > * + * { margin-block-start: 0.6rem; }
pre { max-block-size: 24rem; overflow: auto; margin: 0; padding: 1rem; border-radius: 0.5rem; background: var(--ground); white-space: pre-wrap; unicode-bidi: plaintext; font: 0.8125rem/1.7 'Vazirmatn', sans-serif; }
.repair { display: grid; gap: 0.4rem; padding: 0.75rem 1rem; border: 1.5px solid var(--good); border-radius: 0.6rem; }
.repair label { display: flex; align-items: center; gap: 0.5rem; font-weight: 800; }
.repair input { inline-size: 1.2rem; block-size: 1.2rem; min-block-size: 0; }
.repair ul, .notice ul { padding-inline-start: 1.25rem; list-style: disc; overflow-wrap: anywhere; }
.fine { display: flex; align-items: center; gap: 0.4rem; color: var(--good); font-weight: 600; }
.foot { padding-block-start: 1rem; border-block-start: 1px solid var(--line); }
</style>
