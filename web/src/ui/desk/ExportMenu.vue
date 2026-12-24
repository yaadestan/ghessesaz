<script setup lang="ts">
import { computed } from 'vue'
import { creditsOf } from '@/application/project'
import { creditLine } from '@/domain/library/asset'
import { useStory } from '../stores/story'
import { download } from '../download'
import { when } from '../menu/menu'
import { Archive, Captions, ChevronDown, Download, FileMusic, FolderDown, UsersRound } from '@lucide/vue'
import { openMenu } from '../menu/menu'
import { useProduction } from '../stores/production'
import { useSound } from '../stores/sound'

/** Everything the story can leave the studio as. */
const sound = useSound()
const production = useProduction()
const story = useStory()
const credits = computed(() => creditsOf(story.project))
const saveCredits = () => download(new Blob([`صداهای «${story.project.title}»\n\n${credits.value.map(creditLine).join('\n')}\n`], { type: 'text/plain;charset=utf-8' }), 'نام سازندگان صداها.txt')
const open = (event: MouseEvent) =>
  openMenu(event, production.remaining.length ? 'خروجی از آن‌چه تا حالا ساخته شده' : 'خروجی', [
    {
      items: [
        { name: 'فایل قصه: MP3، WAV یا صفحهٔ خواندنی', icon: FileMusic, disabled: sound.isSilent, run: () => (sound.finishing = true) },
        { name: 'زیرنویس (SRT)', icon: Captions, disabled: sound.isSilent, run: sound.saveSubtitles },
        ...when(credits.value.length, { name: 'نام سازندگان صداها', icon: UsersRound, run: saveCredits }),
        { name: 'همهٔ تکه‌ها برای ffmpeg، Audacity و Reaper', icon: FolderDown, disabled: sound.isSilent, run: () => sound.save('parts') },
      ],
    },
    { items: [{ name: 'پشتیبان کامل قصه', icon: Archive, run: sound.saveBackup }] },
  ])
</script>

<template>
  <button type="button" class="export" aria-haspopup="menu" :disabled="Boolean(sound.rendering)" @click="open"><Download :size="18" aria-hidden="true" /><span>خروجی</span><ChevronDown :size="16" aria-hidden="true" /></button>
</template>

<style scoped>
.export { border-color: var(--accent); font-weight: 800; }
@media (max-width: 47.99rem) { span { display: none; } }
</style>
