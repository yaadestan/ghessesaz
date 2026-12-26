<script setup lang="ts">
import { Volume2 } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { VoiceSample } from '@/domain/casting/voiceSample'
import type { PerformerName } from '@/domain/story/delivery'
import { isIpa, readIpa } from '@/domain/text/phonemes'
import type { Spot } from '@/domain/text/lexicon'
import ProgressLine from '../components/ProgressLine.vue'
import { passageAt, type Passage } from '@/domain/text/passage'
import { usePronunciation, type Hearing } from '../stores/pronunciation'
import SpellingEditor from './SpellingEditor.vue'

/** Change how one word is said, hear it, and keep it in the dictionary. Whoever uses it adds what should happen next. */
const props = defineProps<{ word: string; performer: PerformerName; /** Where the word stands, to hear it there. */ sentence?: string; /** Which of the same words in the sentence it is, to say only this one in another way. */ nth?: number; said?: readonly Spot[]; /** Whose voice says it; the narrator's without one. */ sample?: VoiceSample }>()
const emit = defineEmits<{ saved: []; here: [use: string | undefined] }>()
const pronunciation = usePronunciation()
const use = ref('')
const own = computed(() => props.said?.find(({ word, nth }) => word === props.word && nth === props.nth))
const others = computed(() => (props.said ?? []).filter((spot) => spot !== own.value))
const scope = ref<'here' | 'everywhere'>('everywhere')
watch(() => [props.word, props.performer, props.nth] as const, ([word, performer]) => {
  use.value = own.value?.use ?? pronunciation.spellingOf(performer, word) ?? word
  scope.value = props.nth === undefined ? 'everywhere' : 'here'
}, { immediate: true })
const usable = computed(() => (isIpa(use.value) || use.value.startsWith('/') ? Boolean(readIpa(use.value.slice(1, -1))) : Boolean(use.value)))
const known = computed(() => own.value || pronunciation.own[props.performer].some(({ word }) => word === props.word))

/** The word where it stands in the sentence; without one, between two rests, because alone Pokka often goes on babbling after it. */
const inSentence = (): Passage => passageAt(props.sentence ?? '', props.word, props.nth) ?? { before: 'مریم گفت:', words: props.word, after: '. بعد مریم خندید.' }
function hear(passage: Hearing) {
  const here = scope.value === 'here'
  return pronunciation.hear({ ...passage, said: here ? [...others.value, { word: props.word, nth: props.nth!, use: use.value }] : others.value }, { tried: here ? [] : [{ word: props.word, use: use.value }], sample: props.sample })
}

function save() {
  if (scope.value === 'here') {
    emit('here', use.value)
    return emit('saved')
  }
  if (own.value) emit('here', undefined)
  pronunciation.set(props.performer, props.word, use.value)
  emit('saved')
}
function forget() {
  if (own.value) emit('here', undefined)
  else pronunciation.forget(props.performer, props.word)
  use.value = pronunciation.spellingOf(props.performer, props.word) ?? props.word
}
</script>

<template>
  <form @submit.prevent="save">
    <SpellingEditor v-model="use" :word="word" />
    <fieldset v-if="nth !== undefined" class="scope">
      <legend>کجا این‌طور خوانده شود؟</legend>
      <button type="button" class="choice" :aria-pressed="scope === 'here'" @click="scope = 'here'">فقط همین‌جا</button>
      <button type="button" class="choice" :aria-pressed="scope === 'everywhere'" @click="scope = 'everywhere'">هر جا «{{ word }}» آمد</button>
    </fieldset>
    <div class="actions">
      <template v-if="performer === 'pokka'">
        <button type="button" :disabled="!usable || Boolean(pronunciation.hearing)" title="یک بار عادی و یک بار آهسته" @click="hear(inSentence())"><Volume2 :size="18" aria-hidden="true" />{{ pronunciation.hearing ? 'صبر کن…' : 'بشنو' }}</button>
        <button v-if="sentence" type="button" :disabled="!usable || Boolean(pronunciation.hearing)" @click="hear({ before: '', words: sentence, after: '' })">کل جمله را بشنو</button>
      </template>
      <span v-else class="quiet">نتیجه را بعد از ساختن می‌شنوی؛ پیش‌شنیدن از اعتبار ElevenLabs کم می‌کرد.</span>
      <slot :save="save" :usable="usable" :scope="scope"><button class="primary" type="submit" :disabled="!usable">ذخیره</button></slot>
      <button v-if="known" type="button" class="bare" @click="forget">برگرداندن تلفظ اول</button>
    </div>
    <ProgressLine v-if="pronunciation.hearing?.share !== undefined" :share="pronunciation.hearing.share" label="آماده‌کردن Pokka" />
    <p v-if="pronunciation.error" class="warn" role="alert">{{ pronunciation.error }}</p>
  </form>
</template>

<style scoped>
.scope { display: flex; flex-wrap: wrap; gap: 0.35rem; border: 0; }
.scope legend { margin-block-end: 0.3rem; }
form { display: grid; gap: 0.9rem; min-inline-size: 0; }
</style>
