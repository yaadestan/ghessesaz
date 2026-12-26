<script setup lang="ts">
import { computed, ref } from 'vue'
import { GENDERS, guessGender, type Gender } from '@/domain/casting/gender'
import { briefFor, refusedWords } from '@/domain/casting/voiceBrief'
import { writeCard } from '@/domain/library/voiceCard'
import { MOOD_IDS, MOODS } from '@/domain/story/mood'
import CopyButton from './CopyButton.vue'

/** How a voice with all its moods is made and used, with everything ready to be copied for the character that the reader has in mind. */
const character = ref('مادربزرگ')
const chosen = ref<Gender>()
const name = computed(() => character.value.trim() || 'سارا')
const gender = computed(() => chosen.value ?? guessGender(name.value))
const lines = computed(() => MOOD_IDS.map((mood) => ({ mood, ...briefFor(name.value, mood, undefined, gender.value) })))
const card = computed(() => writeCard({ name: name.value, gender: gender.value, age: 'میان‌سال', roles: [name.value], about: 'گرم و مهربان' }))
const folder = computed(() => [gender.value && GENDERS[gender.value], name.value].filter(Boolean).join('/'))
const refused = computed(() => refusedWords(name.value))
</script>

<template>
  <h2 id="make-voice">یک صدای تازه با همهٔ لحن‌ها بساز</h2>
  <p>هر صدا یک پوشه است، با یک فایل ۳ تا ۵ ثانیه‌ای برای هر لحن. نام نقش را بنویس تا متن‌ها برای همان آماده شوند.</p>
  <div class="who">
    <label>نقش<input v-model="character" @input="chosen = undefined" /></label>
    <label>صدای<select :value="gender ?? ''" @change="chosen = (($event.target as HTMLSelectElement).value || undefined) as Gender | undefined"><option value="">فرقی ندارد</option><option v-for="(title, id) in GENDERS" :key="id" :value="id">{{ title }}</option></select></label>
  </div>
  <p v-if="refused.length" class="warn">ElevenLabs توصیف صدای کودک را نمی‌پذیرد. برای بچه‌ها صدای یک بازیگر بزرگسال با صدای زیر بخواه.</p>
  <ol class="making">
    <li>
      <h3>صدا را پیدا کن</h3>
      <p>یکی از این سه راه:</p>
      <ul>
        <li><b>خودت بخوان:</b> رایگان است. در اتاق ساکت، نزدیک میکروفون و بدون آهنگ.</li>
        <li><b>در همین برنامه، با کلید ElevenLabs:</b> در کارت نقش، سه صدا پیشنهاد بگیر، یکی را انتخاب کن و لحن‌های مانده را با همان بساز. بعد «برای قصه‌های بعد نگه دار» را بزن؛ گام‌های ۳ و ۴ لازم نیست.</li>
        <li><b>در سایت ElevenLabs:</b> در بخش Voices، یک صدای تازه با Voice Design بساز و این توصیف را بگذار.</li>
      </ul>
      <p class="sample" dir="ltr">{{ lines[0]!.description }}</p>
      <CopyButton :text="lines[0]!.description" label="کپی توصیف" />
    </li>
    <li>
      <h3>هر لحن را با همان صدا بگیر</h3>
      <p>در ElevenLabs مدل v4 و زبان فارسی را انتخاب کن. نوشتهٔ داخل [ ] لحن را می‌گوید و خوانده نمی‌شود. از هر کدام دو بار بگیر و بهتر را نگه دار. اگر شخصیت در یک لحن عوض شد، مثلاً موش دیگر جیرجیرو نبود، اولش صدا را هم بگو: <span dir="ltr">[tiny squeaky mouse voice]</span>.</p>
      <ul class="lines">
        <li v-for="{ mood, script } in lines" :key="mood"><b>{{ MOODS[mood] }}</b><span dir="rtl">{{ script }}</span><CopyButton :text="script" label="کپی" /></li>
      </ul>
    </li>
    <li>
      <h3>در پوشه بگذار</h3>
      <p>هر فایل را به نام لحنش ذخیره کن، مثل <bdi>{{ folder }}/خوشحال.mp3</bdi>. فقط «معمولی» لازم است؛ بقیه بازی را بهتر می‌کنند. کنارشان فایلی به نام <bdi>کارت.txt</bdi> بساز تا برنامه بداند صدا به چه نقش‌هایی می‌آید:</p>
      <pre class="sample">{{ card }}</pre>
      <CopyButton :text="card" label="کپی کارت" />
      <p>در «نقش‌ها» هر چند نام که می‌خواهی با ویرگول بنویس. اگر «زن» یا «مرد» هم بنویسی، به هر زن یا مرد دیگری هم می‌رسد.</p>
    </li>
    <li>
      <h3>به کارش ببر</h3>
      <p>در «صداها»، «آوردن پوشه» را بزن یا پوشه را روی صفحه رها کن. در برنامهٔ نصب‌شده آن را در «پوشهٔ صداهای من» بگذار؛ خودش می‌آید. بعد «صدای آماده بده» به هر نقش صدای مناسبش را می‌دهد، و در کارت نقش از «از شخصیت‌های من» می‌توانی عوضش کنی.</p>
    </li>
  </ol>
  <p><b>چه چیزی را نباید پخش کرد؟</b> صدای کسی را بی‌اجازه نساز. صدایی را که با ElevenLabs ساخته‌ای برای قصه‌های خودت نگه دار و فایل‌هایش را در پروژهٔ عمومی نگذار؛ <a href="https://elevenlabs.io/use-policy" target="_blank" rel="noopener">قوانینش</a> دادن خروجی به دیگران و به کار بردنش در مدل‌های دیگر را محدود کرده است. حساب رایگان اجازهٔ استفادهٔ تجاری هم ندارد.</p>
</template>

<style scoped>
h2 { margin-block-start: 1.5rem; scroll-margin-block-start: 5rem; }
.who { display: flex; flex-wrap: wrap; gap: 1rem; }
label { display: grid; gap: 0.25rem; font-weight: 600; }
.making { display: grid; gap: 1.25rem; list-style: persian; padding-inline-start: 2rem; inline-size: 100%; }
.making > li { display: list-item; }
.making > li > * + * { margin-block-start: 0.6rem; }
.making > li::marker { font: 1.75rem 'Lalezar', sans-serif; color: var(--accent); }
ul { display: grid; gap: 0.4rem; list-style: disc; padding-inline-start: 1.25rem; }
.lines { list-style: none; padding: 0; gap: 0.6rem; }
.lines li { display: grid; grid-template-columns: 6.5rem 1fr auto; align-items: center; gap: 0.75rem; }
.sample { margin: 0; padding: 0.75rem; border-radius: 0.6rem; background: var(--note); font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 40rem) { .lines li { grid-template-columns: 1fr auto; } .lines span { grid-column: 1 / -1; grid-row: 2; } }
</style>
