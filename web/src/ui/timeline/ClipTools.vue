<script setup lang="ts">
import { AudioWaveform, Eraser, Repeat, RotateCcw, ScissorsLineDashed, SquareSplitHorizontal, Timer, Volume2, VolumeX } from '@lucide/vue'
import { computed } from 'vue'
import { SPEEDS } from '@/domain/production/shaping'
import SecondsField from '../components/SecondsField.vue'
import { exact, fa } from '../digits'
import { useSound } from '../stores/sound'
import { useSoundEditor } from '../editor/soundEditor'
import { GAIN } from '../editor/useSoundTools'
import { useClipTools } from './useClipTools'

/** Everything about the chosen clip in one row over the tracks, so that nothing has to be looked for. */
const sound = useSound()
const editor = useSoundEditor()
const { clip, edit, length, usable, changed, has, marked, gap, gain, fade, speed, mute, silenceAt, takeOut, cutBefore, cutAfter, mend, repeat, reset } = useClipTools()
const here = computed(() => has(sound.at))
const [comes, goes] = [computed(() => edit.value.fade?.[0] ?? 0), computed(() => edit.value.fade?.[1] ?? 0)]
const number = (event: Event) => Number((event.target as HTMLInputElement).value)
const NEEDLE = 'نشانگر را روی همین تکه ببر'
</script>

<template>
  <div class="tools" dir="rtl" role="toolbar" aria-label="تنظیم تکهٔ انتخاب‌شده">
    <p v-if="!clip" class="quiet">یک تکه را انتخاب کن تا ابزارهایش این‌جا بیاید. برای علامت زدن یک بازه، Shift را نگه دار و روی خط‌کش بکش.</p>
    <template v-else>
      <b class="name" :title="clip.label">{{ clip.speaker ?? clip.label }}</b>
      <span v-if="clip.overlap" class="set">{{ clip.overlap === 'together' ? 'هم‌زمان با قبلی' : 'روی حرف قبلی' }}<button type="button" title="بعد از حرف قبلی گفته شود" @click="gap(0)">پشت سرش</button></span>
      <span v-else class="set">سکوت پیش <SecondsField :model-value="clip.gap" label="سکوت پیش از این تکه" @update:model-value="gap" /></span>
      <template v-if="usable">
        <label class="set">بلندی<input type="range" dir="ltr" :min="GAIN.least" :max="GAIN.most" step="0.5" :value="edit.gain ?? 0" title="دوبار کلیک: معمولی" @dblclick="gain(0)" @change="gain(number($event))" /><output>{{ edit.gain ? `${edit.gain > 0 ? '+' : '−'}${exact(Math.abs(edit.gain))}` : '۰' }}</output></label>
        <label class="set">تندی<input type="range" dir="ltr" :min="SPEEDS.least" :max="SPEEDS.most" step="0.05" :value="edit.speed ?? 1" title="دوبار کلیک: معمولی. زیر و بم صدا عوض نمی‌شود." @dblclick="speed(1)" @change="speed(number($event))" /><output>{{ exact(edit.speed ?? 1) }}×</output></label>
        <span class="set">آمدن <SecondsField :model-value="comes" label="آرام آمدن صدا" :most="length" @update:model-value="fade($event, goes)" /></span>
        <span class="set">رفتن <SecondsField :model-value="goes" label="آرام رفتن صدا" :most="length" @update:model-value="fade(comes, $event)" /></span>
        <i />
        <button type="button" class="open" title="منحنی بلندی، افکت‌ها، اکولایزر و ویرایش بازه‌ها (E)" @click="editor.open(clip.id)"><AudioWaveform :size="17" aria-hidden="true" />ویرایش صدا</button>
        <button type="button" :disabled="!here" :title="here ? 'در جای نشانگر، نزدیک‌ترین جای خلوت صدا (S)' : NEEDLE" @click="silenceAt(sound.at)"><Timer :size="17" aria-hidden="true" />سکوت این‌جا</button>
        <button type="button" class="icon" :disabled="!here" aria-label="پیش از نشانگر بریده شود" :title="here ? 'پیش از نشانگر بریده شود (Q)' : NEEDLE" @click="cutBefore(sound.at)"><SquareSplitHorizontal :size="17" class="flip" aria-hidden="true" /></button>
        <button type="button" class="icon" :disabled="!here" aria-label="بعد از نشانگر بریده شود" :title="here ? 'بعد از نشانگر بریده شود (W)' : NEEDLE" @click="cutAfter(sound.at)"><SquareSplitHorizontal :size="17" aria-hidden="true" /></button>
        <button type="button" :disabled="!marked" :title="marked ? 'بازهٔ علامت‌خورده از این تکه برداشته شود (X)' : 'اول با Shift و کشیدن روی خط‌کش، بازه‌ای را داخل این تکه علامت بزن'" @click="takeOut"><ScissorsLineDashed :size="17" aria-hidden="true" />حذف بازه</button>
        <button v-if="edit.splices?.length" type="button" :title="`${fa(edit.splices.length)} برش یا سکوت داخلی`" @click="mend"><Eraser :size="17" aria-hidden="true" />برش‌های داخلی را بردار</button>
        <button type="button" class="icon" :aria-pressed="Boolean(edit.muted)" :aria-label="edit.muted ? 'شنیده شود' : 'بی‌صدا'" :title="edit.muted ? 'شنیده شود (M)' : 'بی‌صدا (M)'" @click="mute"><component :is="edit.muted ? VolumeX : Volume2" :size="17" aria-hidden="true" /></button>
        <button type="button" class="icon" aria-label="تکرار همین تکه" title="همین تکه پشت سر هم پخش شود (P)" @click="repeat"><Repeat :size="17" aria-hidden="true" /></button>
      </template>
      <button v-if="changed || clip.overlap" type="button" class="icon" aria-label="همه‌چیز این تکه مثل اول" title="همه‌چیز این تکه مثل اول" @click="reset"><RotateCcw :size="17" aria-hidden="true" /></button>
    </template>
  </div>
</template>

<style scoped>
.tools { display: flex; align-items: center; gap: 0.35rem 0.6rem; min-block-size: 2.7rem; padding: 0.2rem 0.75rem; overflow-x: auto; border-block-start: 1px solid var(--line); font-size: 0.8125rem; scrollbar-width: none; }
.tools > * { flex: none; }
.name { max-inline-size: 9rem; overflow: hidden; color: var(--accent); font-size: 0.9375rem; text-overflow: ellipsis; white-space: nowrap; }
.set { display: flex; align-items: center; gap: 0.35rem; white-space: nowrap; }
.set input[type='range'] { inline-size: 6.5rem; }
output { min-inline-size: 2.6rem; font-variant-numeric: tabular-nums; font-weight: 700; }
button { min-block-size: 2rem; padding-inline: 0.5rem; font-size: inherit; }
.icon { inline-size: 2.1rem; padding: 0; }
button[aria-pressed='true'] { background: var(--saffron); color: var(--ink); }
.open { border-color: var(--accent); color: var(--accent); }
.flip { scale: -1 1; }
i { inline-size: 1px; block-size: 1.4rem; background: var(--line); }
.tools :deep(.time) { gap: 0.2rem; }
.tools :deep(.time input) { inline-size: 3.4rem; }
@media (pointer: coarse) { button { min-block-size: 2.75rem; } .icon { inline-size: 2.75rem; } }
</style>
