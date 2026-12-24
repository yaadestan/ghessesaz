<script setup lang="ts">
import { Download, Hammer, LibraryBig, Square, Theater } from '@lucide/vue'
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { describedSounds } from '@/application/makeSounds'
import { sampleFor } from '@/domain/casting/casting'
import { inkOf } from '../colours'
import MakingStatus from '../components/MakingStatus.vue'
import PerformerOptions from '../components/PerformerOptions.vue'
import PlayButton from '../components/PlayButton.vue'
import SceneSounds from '../components/SceneSounds.vue'
import SpokenLines from '../components/SpokenLines.vue'
import { useMenus } from '../desk/useMenus'
import { fa } from '../digits'
import { useProduction } from '../stores/production'
import { useSound } from '../stores/sound'
import { useStory } from '../stores/story'
import { useTroupe } from '../stores/troupe'

/** The whole story made without the studio: who speaks, the lines, then the sounds. The work goes on when the studio is opened meanwhile. */
const emit = defineEmits<{ done: [] }>()
const story = useStory()
const production = useProduction()
const sound = useSound()
const troupe = useTroupe()
const menus = useMenus()
const top = useTemplateRef<HTMLElement>('top')
onMounted(() => top.value?.focus())

const cast = computed(() => story.characters.map((name) => ({ name, ink: inkOf(name, story.characters), sample: production.paid ? undefined : sampleFor(story.project.samples, name, 'neutral') })))
const described = computed(() => describedSounds(story.project).length)
const left = computed(() => production.remaining.length)
// Pokka needs a voice for everybody; the ready ones are free and can be changed in the studio.
watch(() => !production.paid && story.silentCharacters.length > 0, (silent) => void (silent && troupe.castReady()), { immediate: true })
</script>

<template>
  <h1 ref="top" tabindex="-1">«{{ story.project.title }}» را همین‌جا بسازیم؟</h1>
  <p>اگر می‌خواهی اول چیزی را عوض کنی، یک‌راست به استودیو برو. قصه‌ات ذخیره شده است.</p>

  <section class="part" aria-labelledby="speech">
    <h2 id="speech">حرف‌ها</h2>
    <ul class="cast"><li v-for="{ name, ink, sample } in cast" :key="name" :style="{ '--voice': ink }"><PlayButton v-if="sample" :id="sample.id" :sound="sample.audio" :label="`شنیدن صدای ${name}`" /><b class="voice">{{ name }}</b><button v-if="!production.paid" type="button" class="icon" :aria-label="`صدای دیگر برای ${name}`" title="صدای دیگر از کتابخانه" @click="menus.voiceFromLibrary(name, 'neutral')"><LibraryBig :size="18" aria-hidden="true" /></button></li></ul>
    <PerformerOptions />
    <p v-if="story.guesses" class="notice">گویندهٔ {{ fa(story.guesses) }} جمله را حدس زده‌ام. بهتر است پیش از ساختن، در استودیو نگاهشان کنی.</p>
    <MakingStatus />
    <div class="actions">
      <button v-if="production.running" type="button" @click="production.stop()"><Square :size="18" aria-hidden="true" />نگه دار</button>
      <template v-else-if="left">
        <button type="button" class="primary" :disabled="Boolean(production.missing)" @click="production.makeStory()"><Hammer :size="20" aria-hidden="true" />{{ production.share ? `${fa(left)} تکهٔ مانده را بساز` : 'حرف‌ها را بساز' }}</button>
        <span class="quiet">{{ production.missing }}</span>
      </template>
      <p v-else class="fine" role="status">همهٔ حرف‌ها ساخته شد.</p>
    </div>
    <SpokenLines />
  </section>

  <section v-if="described" class="part" aria-labelledby="scene">
    <h2 id="scene">صداهای صحنه و آهنگ</h2>
    <SceneSounds />
  </section>

  <div class="actions end">
    <button v-if="!left" type="button" :disabled="Boolean(sound.rendering)" @click="sound.save('mp3')"><Download :size="18" aria-hidden="true" />دانلود MP3</button>
    <button type="button" class="forward" :class="{ primary: !left }" @click="emit('done')"><Theater :size="20" aria-hidden="true" />{{ production.running ? 'برو به استودیو، ساختن ادامه دارد' : left ? 'برو به استودیو' : 'بشنو و ویرایش کن در استودیو' }}</button>
  </div>
</template>

<style scoped>
h1 { font-size: clamp(1.6rem, 4vw, 2.2rem); }
h1:focus { outline: none; }
.part { display: grid; gap: 1rem; padding: 1rem 1.25rem; border: 1.5px solid var(--line); border-radius: 0.75rem; }
.cast { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; }
.cast li { display: flex; align-items: center; gap: 0.5rem; }
.fine { color: var(--good); font-weight: 600; }
.end { padding-block-start: 1rem; border-block-start: 1px solid var(--line); }
.forward { margin-inline-start: auto; }
</style>
