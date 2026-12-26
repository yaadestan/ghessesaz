<script setup lang="ts">
import { Delete } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { CONSONANTS, guessSounds, inSlashes, isIpa, readIpa, VOWELS, type Phoneme } from '@/domain/text/phonemes'
import { usePlayer } from '../player'
import { phonemeSound } from './phonemeSound'

/** How a word should sound: by marks on its letters, by phonemes, or with another spelling. */
const props = defineProps<{ word: string }>()
const use = defineModel<string>({ required: true })
const MARKS = { زبر: '\u064e', زیر: '\u0650', پیش: '\u064f', تشدید: '\u0651', ساکن: '\u0652' }

const byPhonemes = ref(isIpa(use.value))
const letters = computed(() => use.value.match(/[^\p{M}]\p{M}*/gu) ?? [])
const letter = ref(0)
const sounds = computed(() => readIpa(use.value.slice(1, -1)) ?? [])
/** The new phoneme goes before this one; at the end when it is the number of phonemes. */
const caret = ref(0)
watch(() => props.word, () => {
  byPhonemes.value = isIpa(use.value)
  letter.value = 0
  caret.value = sounds.value.length
}, { immediate: true })

function choose(phonemes: boolean) {
  if (byPhonemes.value === phonemes) return
  byPhonemes.value = phonemes
  use.value = phonemes ? inSlashes(guessSounds(use.value)) : props.word
  caret.value = sounds.value.length
}
function toggle(mark: string) {
  const written = [...letters.value]
  const now = written[letter.value]
  if (!now) return
  const others = [...now.slice(1)].filter((m) => (mark === MARKS.تشدید ? m !== mark : m === MARKS.تشدید))
  written[letter.value] = now[0] + others.join('') + (now.includes(mark) ? '' : mark)
  use.value = written.join('').normalize('NFC')
}
const { play } = usePlayer()
/** It is heard as well, in its familiar word: hardly anybody knows these signs by heart. */
function insert({ ipa }: Phoneme) {
  use.value = inSlashes(sounds.value.toSpliced(caret.value, 0, ipa))
  caret.value++
  void play(`phoneme-${ipa}`, phonemeSound({ ipa }))
}
function erase() {
  if (!caret.value) return
  use.value = inSlashes(sounds.value.toSpliced(caret.value - 1, 1))
  caret.value--
}
const unreadable = computed(() => byPhonemes.value && !sounds.value.length)
</script>

<template>
  <div class="editor">
    <div class="ways" role="radiogroup" aria-label="روش نوشتن تلفظ">
      <button type="button" role="radio" :aria-checked="!byPhonemes" @click="choose(false)">با اعراب یا املای دیگر</button>
      <button type="button" role="radio" :aria-checked="byPhonemes" @click="choose(true)">با فونم</button>
    </div>

    <template v-if="byPhonemes">
      <div class="row" dir="ltr" role="group" aria-label="فونم‌های کلمه، از چپ به راست">
        <template v-for="(sound, i) in sounds" :key="i">
          <span v-if="caret === i" class="caret" aria-hidden="true" />
          <button type="button" class="tile" :aria-label="`${sound}؛ بعد از این بنویس`" :aria-pressed="caret === i + 1" @click="caret = i + 1">{{ sound }}</button>
        </template>
        <span v-if="caret >= sounds.length" class="caret" aria-hidden="true" />
        <button type="button" class="erase" :disabled="!caret" aria-label="پاک کردن فونم پیش از نشانگر" title="پاک کردن" @click="erase"><Delete :size="20" aria-hidden="true" /></button>
      </div>
      <p v-if="unreadable" class="warn" role="status">دست‌کم یک فونم فارسی لازم است.</p>
      <p class="quiet">فارسی مصوت کوتاه را نمی‌نویسد، پس حدس اول شاید <span class="ipa">æ e o</span> کم داشته باشد. جایش را بزن و از پایین اضافه کن؛ هر فونم را که بزنی، در یک کلمهٔ آشنا می‌شنوی.</p>
      <div v-for="(group, name) in { مصوت: VOWELS, صامت: CONSONANTS }" :key="name" class="keys" role="group" :aria-label="name">
        <button v-for="phoneme in group" :key="phoneme.ipa" type="button" class="key" :title="`مثل «${phoneme.word}»`" @click="insert(phoneme)"><b class="ipa">{{ phoneme.ipa }}</b><small>{{ phoneme.letters }}</small></button>
      </div>
    </template>

    <template v-else>
      <div class="row" role="group" aria-label="حرف‌های کلمه؛ یکی را انتخاب کن">
        <button v-for="(written, i) in letters" :key="i" type="button" class="tile" :aria-pressed="letter === i" @click="letter = i">{{ written }}</button>
      </div>
      <div class="marks" role="group" aria-label="اعراب حرف انتخاب‌شده">
        <button v-for="(mark, name) in MARKS" :key="name" type="button" :aria-pressed="letters[letter]?.includes(mark)" @click="toggle(mark)"><span aria-hidden="true">ـ{{ mark }}</span>{{ name }}</button>
      </div>
      <label>یا این‌طور بنویس<input v-model.trim="use" /></label>
    </template>
  </div>
</template>

<style scoped>
.editor { display: grid; gap: 0.75rem; min-inline-size: 0; }
.ways { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.ways [aria-checked='true'], .tile[aria-pressed='true'], .marks [aria-pressed='true'] { background: var(--saffron); border-color: var(--saffron); color: var(--ink); font-weight: 800; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem; min-block-size: 3.25rem; padding: 0.4rem; border: 1.5px solid var(--line); border-radius: 0.6rem; background: var(--field); }
.tile { min-inline-size: 2.5rem; padding-inline: 0.5rem; font-size: 1.25rem; }
.caret { inline-size: 3px; block-size: 2rem; border-radius: 2px; background: var(--accent); }
.erase { margin-inline-start: auto; padding-inline: 0.6rem; border-color: transparent; }
.marks { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.marks button { padding-inline: 0.7rem; }
.marks span { font-size: 1.35rem; line-height: 1; }
.keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(3.1rem, 1fr)); gap: 0.3rem; }
.key { display: grid; gap: 0; min-block-size: 3.25rem; padding: 0.2rem; line-height: 1.4; }
.key b { font-size: 1.15rem; font-weight: 600; }
.key small { color: var(--quiet); }
.ipa { unicode-bidi: isolate; direction: ltr; }
label { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
label input { flex: 1 1 10rem; min-inline-size: 0; }
</style>
