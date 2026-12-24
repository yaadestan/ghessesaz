<script setup lang="ts">
import { Download } from '@lucide/vue'

/** For visitors of the website: the program for Windows, under names that every release keeps. */
const FILES = 'https://github.com/yaadestan/ghessesaz/releases/latest/download'
</script>

<template>
  <p class="actions">
    <a class="button primary" :href="`${FILES}/ghessesaz-windows-setup-offline.exe`"><Download :size="18" aria-hidden="true" />دانلود برنامهٔ ویندوز</a>
    <span class="quiet">حدود ۶۵۰ مگابایت، مدل‌ها هم داخلش است. <a :href="`${FILES}/ghessesaz-windows-setup.exe`">نسخهٔ کم‌حجم</a> مدل‌ها را خودش دانلود می‌کند.</span>
  </p>
</template>
