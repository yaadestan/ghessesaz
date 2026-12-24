<script setup lang="ts">
import type { PromptWishes } from '@/domain/story/promptWishes'
import { fa } from '../digits'

/** The finer points of a script, for who wants to decide them. */
const wishes = defineModel<PromptWishes>({ required: true })
</script>

<template>
  <div class="wishes">
    <details>
      <summary>قالب برنامه</summary>
      <label>نام برنامه<input v-model="wishes.show" placeholder="اختیاری، مثلاً: رادیو قصه" /></label>
      <label>شروع
        <select v-model="wishes.intro">
          <option value="hook">کنجکاوکننده، با یک سؤال یا راز</option><option value="classic">یکی بود، یکی نبود</option><option value="radio">برنامهٔ رادیویی، با آرم و مجری</option><option value="chat">سلام و گپ با شنونده</option>
          <option value="riddle">با یک چیستان</option><option value="scene">با صحنه‌ای از وسط ماجرا</option><option value="custom">خودم می‌گویم…</option><option value="none">نداشته باشد</option>
        </select>
      </label>
      <input v-if="wishes.intro === 'custom'" v-model="wishes.introWish" aria-label="شروع برنامه چطور باشد" placeholder="مثلاً: به بچه‌های کلاس اول سلام کند" />
      <label>پایان
        <select v-model="wishes.outro">
          <option value="recap">جمع‌بندی، یک فکر و خداحافظی</option><option value="short">یک جمله و خداحافظی</option><option value="questions">سه پرسش برای گفت‌وگو</option><option value="activity">یک کار جالب برای انجام دادن</option>
          <option value="sleep">لالایی‌وار، برای خواب</option><option value="next">کنجکاوی برای قسمت بعد</option><option value="credits">پایان رادیویی، با آرم و مجری</option><option value="custom">خودم می‌گویم…</option><option value="none">با آخر قصه تمام شود</option>
        </select>
      </label>
      <input v-if="wishes.outro === 'custom'" v-model="wishes.outroWish" aria-label="پایان برنامه چطور باشد" placeholder="مثلاً: از بچه‌ها بخواهد نقاشی گرگ را بکشند" />
      <label>سؤال وسط قصه
        <select v-model="wishes.asks"><option value="none">نپرسد</option><option value="few">دو سه بار</option><option value="many">زیاد، مثل بازی</option></select>
      </label>
      <p class="note">راوی قصه را نگه می‌دارد، از شنونده می‌پرسد «تو بودی چیکار می‌کردی؟» و سه ثانیه ساکت می‌ماند تا او جواب بدهد.</p>
    </details>

    <details>
      <summary>اجرا</summary>
      <label>زبان
        <select v-model="wishes.language"><option value="spoken">گفتاری و خودمانی</option><option value="mixed">راوی کتابی، نقش‌ها خودمانی</option><option value="written">کتابی و ساده</option></select>
      </label>
      <label>راوی
        <select v-model="wishes.narration"><option value="free">هر جا لازم بود</option><option value="always">حتماً داشته باشد</option><option value="never">نداشته باشد</option></select>
      </label>
      <label>تعداد نقش‌ها
        <select v-model="wishes.cast"><option :value="undefined">هر قدر قصه لازم دارد</option><option v-for="n in [1, 2, 3, 4, 5, 6, 7, 8]" :key="n" :value="n">حداکثر {{ fa(n) }}، غیر از راوی</option></select>
      </label>
      <label>صداهای صحنه
        <select v-model="wishes.sounds"><option value="few">کم و به‌جا</option><option value="rich">زیاد، مثل نمایش رادیویی</option><option value="none">نداشته باشد</option></select>
      </label>
      <label class="check"><input v-model="wishes.music" type="checkbox" />توصیف آهنگ شروع، زیر قصه و پایان</label>
      <label class="check"><input v-model="wishes.voices" type="checkbox" />توصیف صدای هر نقش و متن نمونه برای هر لحن</label>
      <p class="note">برنامه این توصیف‌ها را خودش می‌خواند و موقع ساختن صداها، آهنگ‌ها و نمونه‌ها به کار می‌برد.</p>
    </details>

    <details>
      <summary>خواسته‌های خودم</summary>
      <label>پیام قصه<input v-model="wishes.message" placeholder="مثلاً: کمک خواستن خجالت ندارد" /></label>
      <label>حتماً باشد<input v-model="wishes.include" placeholder="مثلاً: اسم دخترک «آوا» و یک گربه" /></label>
      <label>اصلاً نباشد<input v-model="wishes.avoid" placeholder="مثلاً: مرگ، سیگار، شوخی با ظاهر آدم‌ها" /></label>
    </details>
  </div>
</template>

<style scoped>
.wishes { display: grid; gap: 0.5rem; inline-size: 100%; min-inline-size: 0; }
details { border-block-start: 1px solid var(--line); }
details[open] { display: grid; gap: 0.4rem; padding-block-end: 0.75rem; }
summary { font-weight: 800; text-decoration: none; }
label { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); align-items: center; gap: 0.5rem; margin-block-end: 0.4rem; }
select, input { min-inline-size: 0; inline-size: 100%; }
.check { grid-template-columns: auto minmax(0, 1fr); cursor: pointer; }
.check input { inline-size: auto; }
.note { margin-block-end: 0.4rem; font-size: 0.875rem; color: var(--quiet); }
</style>
