<script setup lang="ts">
import { CONSONANTS, VOWELS, type Phoneme } from '@/domain/text/phonemes'
import PlayButton from '../components/PlayButton.vue'

const GROUPS: Record<string, readonly Phoneme[]> = { 'شش مصوت': VOWELS, 'بیست‌وسه صامت': CONSONANTS }
/** public/phonemes/<Latin letters of the sound>.mp3 */
const fileOf = ({ ipa }: Phoneme) => `phonemes/${[...ipa].map((c) => c.codePointAt(0)!.toString(16)).join('-')}.mp3`
</script>

<template>
  <section aria-labelledby="guide">
    <h2 id="guide">راهنمای فونم</h2>
    <p>فونم یعنی خودِ صدا، نه حرف. «س»، «ص» و «ث» سه حرف‌اند ولی یک صدا دارند: <span class="ipa">s</span>. کلمه را از چپ به راست با صداهایش بنویس: «کدوی» می‌شود <span class="ipa">/kæduje/</span>. روی پخش بزن تا آن را در یک کلمهٔ آشنا بشنوی؛ یک بار عادی و یک بار آهسته.</p>
    <template v-for="(group, name) in GROUPS" :key="name">
      <h3>{{ name }}</h3>
      <ul>
        <li v-for="phoneme in group" :key="phoneme.ipa">
          <PlayButton :id="`phoneme-${phoneme.ipa}`" :sound="fileOf(phoneme)" twice :label="`شنیدن ${phoneme.ipa} در «${phoneme.word}»`" />
          <b class="ipa">{{ phoneme.ipa }}</b>
          <span class="letters">{{ phoneme.letters }}</span>
          <span>{{ phoneme.word }} <span class="ipa quiet">/{{ phoneme.sound }}/</span></span>
        </li>
      </ul>
    </template>
    <p class="quiet">صدای کلمه‌ها را Pokka با صدای راوی برنامه ساخته است.</p>
  </section>
</template>

<style scoped>
section { display: grid; gap: 0.75rem; }
h3 { margin-block-start: 0.5rem; }
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15.5rem), 1fr)); gap: 0 1.5rem; }
li { display: grid; grid-template-columns: auto 2.2rem 3.8rem 1fr; align-items: center; gap: 0.6rem; padding-block: 0.45rem; border-block-end: 1px solid var(--line); }
li b { font-size: 1.35rem; text-align: center; }
.letters { font-size: 1.1rem; }
.ipa { unicode-bidi: isolate; direction: ltr; white-space: nowrap; }
</style>
