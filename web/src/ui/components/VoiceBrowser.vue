<script setup lang="ts">
import { Search, X } from '@lucide/vue'
import { nextTick, useTemplateRef, watch } from 'vue'
import type { ListedVoice } from '@/application/ports'
import { fa } from '../digits'
import { useSettings } from '../stores/settings'
import { useVoices, type VoicePlace } from '../stores/voices'
import StudioKey from './StudioKey.vue'

/** The voices of ElevenLabs: listen to a sample for free, and give one to a character. */
const voices = useVoices()
const settings = useSettings()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')

const PLACES: Record<VoicePlace, string> = { mine: 'صداهای من', shared: 'کتابخانهٔ عمومی' }
const FILTERS = {
  language: ['زبان', { fa: 'فارسی', en: 'انگلیسی', ar: 'عربی', tr: 'ترکی' }],
  gender: ['جنسیت', { female: 'زن', male: 'مرد', neutral: 'خنثی' }],
  age: ['سن', { young: 'جوان', middle_aged: 'میان‌سال', old: 'سال‌خورده' }],
  useCase: ['کاربرد', { characters_animation: 'شخصیت و انیمیشن', narrative_story: 'قصه‌گویی', audiobook: 'کتاب صوتی', conversational: 'گفت‌وگو' }],
} as const

const restrictions = (voice: ListedVoice) =>
  [
    voice.rate && voice.rate > 1 ? `هر حرف با این صدا ${fa(voice.rate)} برابر حساب می‌شود` : '',
    voice.notice === undefined ? '' : voice.notice ? `اگر صاحبش برش دارد، ${fa(voice.notice)} روز پیش خبر می‌دهند` : 'صاحبش هر وقت بخواهد بی‌خبر برش می‌دارد',
    voice.freeAllowed === false ? 'فقط با پلن پولی' : '',
    voice.moderated ? 'متنی که می‌گوید بررسی می‌شود' : '',
  ].filter(Boolean)

watch(() => voices.character, async (now) => {
  if (!now) return dialog.value?.close()
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})
watch(() => settings.elevenLabsKey, () => voices.character && voices.search())
</script>

<template>
  <dialog ref="dialog" aria-labelledby="voices" @cancel.prevent="voices.close()">
    <div v-if="voices.character" class="body">
      <header><h2 id="voices">صدای ElevenLabs برای {{ voices.character }}</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="voices.close()"><X :size="20" aria-hidden="true" /></button></header>
      <StudioKey v-if="!settings.elevenLabsKey.trim()" />
      <template v-else>
        <div class="tabs" role="group" aria-label="کدام صداها">
          <button v-for="(name, id) in PLACES" :key="id" type="button" class="choice" :aria-pressed="voices.place === id" @click="voices.look(id)">{{ name }}</button>
        </div>
        <form role="search" @submit.prevent="voices.search()">
          <input v-model="voices.question.words" type="search" aria-label="جست‌وجوی صدا" placeholder="نام یا ویژگی، مثلاً storyteller" />
          <button type="submit"><Search :size="18" aria-hidden="true" />بگرد</button>
          <label v-for="([title, choices], id) in FILTERS" :key="id">{{ title }}
            <select v-model="voices.question[id]" @change="voices.search()">
              <option :value="undefined">همه</option>
              <option v-for="(name, value) in choices" :key="value" :value="value">{{ name }}</option>
            </select>
          </label>
        </form>
        <p class="quiet">شنیدن نمونه رایگان است. صدایی را بردار که صدای خودت است یا حق استفاده‌اش را داری. صدای کتابخانهٔ عمومی پلن پولی می‌خواهد و یک جای صدا در حسابت پر می‌کند.</p>
      </template>

      <ul v-if="voices.found.length" aria-label="صداها">
        <li v-for="voice in voices.found" :key="voice.id">
          <p><b><bdi>{{ voice.name }}</bdi></b> <span v-if="voice.labels.length" class="quiet" dir="ltr">{{ voice.labels.join(' · ') }}</span></p>
          <p v-if="voice.about" class="about" dir="auto">{{ voice.about }}</p>
          <p v-for="text in restrictions(voice)" :key="text" class="warn">{{ text }}</p>
          <div class="row">
            <audio v-if="voice.preview" controls preload="none" :src="voice.preview" :aria-label="`نمونهٔ ${voice.name}`" />
            <span v-else class="quiet">نمونه ندارد</span>
            <span v-if="voice.blocked" class="warn">برای حساب تو بسته است</span>
            <button v-else type="button" :disabled="Boolean(voices.busy)" @click="voices.choose(voice)">همین برای {{ voices.character }}</button>
          </div>
        </li>
      </ul>
      <p v-else-if="!voices.busy && !voices.error && settings.elevenLabsKey.trim()" class="quiet">صدایی پیدا نشد. فیلترها را کم کن.</p>
      <p v-if="voices.busy" role="status">{{ voices.busy }}…</p>
      <p v-if="voices.error" class="warn" role="alert">{{ voices.error }}</p>
      <button v-if="voices.next && !voices.busy" type="button" class="more" @click="voices.search(true)">بیشتر</button>
    </div>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(44rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 1rem); padding: 1rem 1.25rem 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
.body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.8rem; }
header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
h2 { font-size: 1.35rem; }
.icon { flex: none; inline-size: 2.75rem; min-block-size: 2.75rem; }
.tabs { display: flex; flex-wrap: wrap; gap: 0.35rem; }
button, input, select { min-block-size: 2.75rem; }
form { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
input { flex: 1 1 12rem; min-inline-size: 0; }
label { display: flex; align-items: center; gap: 0.35rem; }
li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.25rem; padding-block: 0.7rem; overflow-wrap: anywhere; }
li + li { border-block-start: 1px solid var(--line); }
.about { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; font-size: 0.875rem; }
.row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
audio { flex: 1 1 14rem; min-inline-size: 0; max-inline-size: 22rem; block-size: 2.75rem; }
.more { justify-self: center; }
</style>
