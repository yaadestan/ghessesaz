<script setup lang="ts">
import { AudioWaveform, MessagesSquare, EllipsisVertical, Settings2, Sparkles } from '@lucide/vue'
import { computed } from 'vue'
import { describedSounds } from '@/application/makeSounds'
import { GENDERS } from '@/domain/casting/gender'
import { sampleFor } from '@/domain/casting/casting'
import { hasNotes } from '@/domain/story/delivery'
import { isSpeech } from '@/domain/story/story'
import { inkOf } from '../colours'
import PlayButton from '../components/PlayButton.vue'
import { fa } from '../digits'
import { openMenu } from '../menu/menu'
import { useDesk } from '../stores/desk'
import { useImprove } from '../stores/improve'
import { useProduction } from '../stores/production'
import { useSettings } from '../stores/settings'
import { useSounds } from '../stores/sounds'
import { useStory } from '../stores/story'
import { useMenus } from './useMenus'

/** Who plays in the story and with which voice. */
const story = useStory()
const desk = useDesk()
const production = useProduction()
const settings = useSettings()
const sounds = useSounds()
const menus = useMenus()
const improve = useImprove()

const cast = computed(() =>
  story.characters.map((name) => ({
    name,
    ink: inkOf(name, story.characters),
    lines: story.project.entries.filter((entry) => isSpeech(entry) && entry.speaker === name).length,
    sample: sampleFor(story.project.samples, name, 'neutral'),
    wrong: story.wrongGender(name),
    hired: Boolean(story.project.studioVoices[name]),
  })),
)
const described = computed(() => describedSounds(story.project))
const ready = computed(() => described.value.filter(({ made }) => made).length)
const maker = computed(() => (production.paid ? 'ElevenLabs' : settings.speechPlace === 'engine' ? 'Pokka روی این کامپیوتر' : 'Pokka در مرورگر'))
const tagged = computed(() => !production.paid && story.project.entries.some((entry) => isSpeech(entry) && hasNotes(entry.text)))

</script>

<template>
  <section class="booth" aria-labelledby="cast">
    <h2 id="cast">نقش‌ها</h2>
    <ul>
      <li v-for="{ name, ink, lines, sample, wrong, hired } in cast" :key="name" :class="{ chosen: desk.character === name }" :style="{ '--voice': ink }" @contextmenu="openMenu($event, name, menus.characterMenu(name))">
        <PlayButton v-if="sample" :id="sample.id" :sound="sample.audio" :label="`شنیدن صدای ${name}`" />
        <span v-else class="none" aria-hidden="true">؟</span>
        <button type="button" class="who" :aria-pressed="desk.character === name" @click="desk.show({ character: name })">
          <b class="voice">{{ name }}</b>
          <span class="quiet">{{ fa(lines) }} جمله{{ production.paid ? (hired ? '، صدا دارد' : '، صدایش هنگام ساختن انتخاب می‌شود') : sample ? '' : '، صدا ندارد' }}</span>
          <span v-if="wrong && !production.paid" class="warn">صدایش به {{ GENDERS[wrong] }} می‌خورد</span>
        </button>
        <button type="button" class="icon" aria-haspopup="menu" :aria-label="`کارهای ${name}`" title="کارهای این نقش (یا کلیک راست)" @click="openMenu($event, name, menus.characterMenu(name))"><EllipsisVertical :size="18" aria-hidden="true" /></button>
      </li>
    </ul>
    <button type="button" class="maker" :aria-pressed="desk.subject === 'maker'" @click="desk.show('maker')"><Settings2 :size="20" aria-hidden="true" /><span>صداها را می‌سازد:<br /><b>{{ maker }}</b><br /><span class="quiet">عوض کن یا کلید بگذار</span></span></button>

    <button v-if="story.segments.length" type="button" class="maker" :aria-pressed="desk.subject === 'lines'" @click="desk.show('lines')"><MessagesSquare :size="20" aria-hidden="true" /><span>حرف‌های نقش‌ها:<br /><b>{{ production.running ? 'در حال ساخت…' : production.remaining.length ? `${fa(story.segments.length - production.remaining.length)} از ${fa(story.segments.length)} آماده است` : `هر ${fa(story.segments.length)} تا آماده است` }}</b><br /><span class="quiet">فهرست را ببین</span></span></button>
    <button v-if="!production.paid && story.segments.length" type="button" class="maker" @click="improve.show()"><Sparkles :size="20" aria-hidden="true" /><span>بهتر کردن با ElevenLabs:<br /><b>{{ improve.proposals ? `${fa(improve.proposals)} جمله پیشنهاد می‌شود` : 'فعلاً پیشنهادی نیست' }}</b><br /><span class="quiet">قیمت را ببین؛ بی دکمه خرجی نیست</span></span></button>
    <button v-if="described.length" type="button" class="maker" :aria-pressed="desk.subject === 'sounds'" @click="desk.show('sounds')"><AudioWaveform :size="20" aria-hidden="true" /><span>صداهای صحنه و آهنگ:<br /><b>{{ sounds.working ? 'در حال ساخت…' : ready < described.length ? `${fa(ready)} از ${fa(described.length)} آماده است` : `هر ${fa(described.length)} تا آماده است` }}</b><br /><span class="quiet">فهرست را ببین</span></span></button>
    <div v-if="tagged" class="notice"><p>تگ‌های داخل [ ] را فقط ElevenLabs اجرا می‌کند. Pokka از رویشان می‌گذرد.</p></div>
    <div v-if="!production.paid && story.misread.length" class="notice">
      <p>Pokka این‌ها را درست نمی‌خواند: <template v-for="(found, i) in story.misread" :key="found.word">{{ i ? '، ' : '' }}«{{ found.word }}» (به‌جایش «{{ found.use }}»)</template></p>
      <button type="button" @click="story.fixMisread()">جایگزین کن</button>
    </div>
  </section>
</template>

<style scoped>
section { display: grid; grid-auto-rows: max-content; align-content: start; gap: 0.75rem; overflow-y: auto; padding: 1rem 0.75rem; scrollbar-width: thin; }
h2 { padding-inline: 0.5rem; font-size: 1.35rem; }
li { display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.5rem; border-radius: 0.6rem; border: 1px solid var(--line); border-inline-start: 5px solid var(--voice); background: var(--field); }
li + li { margin-block-start: 0.4rem; }
li.chosen { outline: 2px solid var(--accent); }
.who { flex: 1; min-inline-size: 0; display: grid; justify-content: stretch; justify-items: start; gap: 0; padding: 0.2rem; border: 0; background: none; line-height: 1.5; text-align: start; }
.who b { font-size: 1.0625rem; }
.who span { font-size: 0.8125rem; }
.who:hover:not(:disabled) { background: none; }
.none { display: grid; place-items: center; flex: none; inline-size: 2.75rem; block-size: 2.75rem; border: 2px dashed var(--quiet); border-radius: 50%; font-weight: 800; }
.maker { justify-content: start; gap: 0.75rem; padding: 0.6rem 0.75rem; line-height: 1.6; text-align: start; }
.maker[aria-pressed='true'] { outline: 2px solid var(--accent); }
.notice { font-size: 0.875rem; }
</style>
