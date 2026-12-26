<script setup lang="ts">
import { FileUp, Mic, Sparkles, Square, X } from '@lucide/vue'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { seconds } from '@/domain/audio/signal'
import { plainText } from '@/domain/story/delivery'
import { fa } from '../digits'
import { keepEnter } from '../enter'
import { useChanger } from '../stores/changer'
import { useSettings } from '../stores/settings'
import { useStory } from '../stores/story'
import { useVoices } from '../stores/voices'
import AccountCredit from './AccountCredit.vue'
import PlayButton from './PlayButton.vue'
import StudioKey from './StudioKey.vue'

/** Say the line yourself, with the acting you want; it comes out in the character's voice. */
const changer = useChanger()
const settings = useSettings()
const story = useStory()
const voices = useVoices()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const allowed = ref(false)
const ready = computed(() => Boolean(settings.elevenLabsKey.trim() && changer.recording && changer.voice && !changer.busy && !changer.listening && (!changer.copied || allowed.value)))

watch(() => changer.subject, async (now) => {
  if (!now) return dialog.value?.close()
  allowed.value = false
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})
function bring(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void changer.bring(file)
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="changer" @cancel.prevent="changer.close()">
    <form v-if="changer.segment" @submit.prevent="changer.run()" @keydown.enter="keepEnter">
      <header><h2 id="changer">بازی خودت، با صدای {{ changer.segment.speaker }}</h2><button type="button" class="icon" aria-label="بستن" title="بستن (Esc)" @click="changer.close()"><X :size="20" aria-hidden="true" /></button></header>
      <p>این جمله را با همان حسی که می‌خواهی بگو. ElevenLabs (Voice Changer) لحن و سرعت تو را نگه می‌دارد و فقط صدا را عوض می‌کند.</p>
      <p class="line">«{{ plainText(changer.segment.text) }}»</p>
      <p class="quiet">فقط صدای خودت، یا صدایی که حق استفاده‌اش را داری. ElevenLabs دربارهٔ فارسی در این ابزار چیزی ننوشته؛ نتیجه را خوب گوش بده.</p>
      <StudioKey v-if="!settings.elevenLabsKey.trim()" />
      <AccountCredit v-else />

      <div class="actions">
        <button type="button" :class="{ live: changer.listening, primary: !changer.recording && !changer.listening }" :disabled="Boolean(changer.busy)" @click="changer.record()"><component :is="changer.listening ? Square : Mic" :size="18" aria-hidden="true" />{{ changer.listening ? 'پایان ضبط' : changer.recording ? 'دوباره ضبط کن' : 'ضبط کن' }}</button>
        <label class="button"><FileUp :size="18" aria-hidden="true" />فایل صدا<input type="file" accept="audio/*" :disabled="Boolean(changer.busy)" @change="bring" /></label>
      </div>
      <p v-if="changer.recording" class="row"><PlayButton id="changer-said" :sound="changer.recording" label="شنیدن ضبط خودت" /><span>ضبط تو، {{ fa(Number(seconds(changer.recording).toFixed(1))) }} ثانیه</span></p>
      <label class="check"><input v-model="changer.clean" type="checkbox" /> نویز اتاق را هم از ضبط من بردار</label>

      <p v-if="!changer.voice" class="notice">{{ changer.segment.speaker }} هنوز صدایی ندارد. <button type="button" @click="voices.open(changer.segment.speaker)">یک صدا انتخاب کن</button></p>
      <label v-if="changer.copied" class="check"><input v-model="allowed" type="checkbox" /> صدای نمونهٔ این نقش صدای خودم است، یا صاحبش اجازه داده کپی شود.</label>

      <ul v-if="changer.made.length" aria-label="ساخته‌شده‌ها">
        <li v-for="take in changer.made" :key="take.seed" class="row">
          <PlayButton :id="`${changer.subject}#${take.seed}`" :sound="() => story.heard(changer.subject, take)" label="شنیدن نتیجه" />
          <span :class="changer.isSound(take) ? 'fine' : 'warn'">{{ changer.isSound(take) ? 'ساخته و در قصه گذاشته شد. با Ctrl+Z برمی‌گردی.' : `در قصه گذاشته شد، ولی شنیدم: «${take.heard}». گوش بده.` }}</span>
        </li>
      </ul>

      <p v-if="changer.busy" role="status">{{ changer.busy }}…</p>
      <p v-if="changer.error" class="warn" role="alert">{{ changer.error }}</p>
      <div class="actions">
        <button type="submit" :class="{ primary: changer.recording }" :disabled="!ready"><Sparkles :size="18" aria-hidden="true" />با صدای {{ changer.segment.speaker }} بساز<template v-if="changer.cost"> (حدود {{ fa(changer.cost) }} واحد)</template></button>
        <button type="button" @click="changer.close()">بستن</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog { inline-size: min(36rem, calc(100vw - 1rem)); max-block-size: calc(100dvh - 1rem); padding: 1rem 1.25rem 1.25rem; border: 0; border-radius: 1rem; background: var(--surface); color: var(--text); }
dialog::backdrop { background: var(--veil); }
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.85rem; }
header { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
h2 { font-size: 1.35rem; }
.icon { flex: none; inline-size: 2.75rem; min-block-size: 2.75rem; }
.line { padding: 0.6rem 0.8rem; border-radius: 0.6rem; background: var(--note); font-size: 1.125rem; }
.actions button, .actions .button { min-block-size: 2.75rem; }
.row { display: flex; align-items: center; gap: 0.6rem; }
.check { display: flex; align-items: center; gap: 0.5rem; min-block-size: 2.75rem; }
.check input { flex: none; inline-size: 1.3rem; min-block-size: 1.3rem; }
.live { background: var(--pomegranate); border-color: var(--pomegranate); color: #fff; }
.fine { color: var(--good); }
</style>
