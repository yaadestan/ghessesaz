<script setup lang="ts">
import { Download } from '@lucide/vue'

/** For visitors of the website: the program for Windows, under a name that every release keeps. */
const FILES = 'https://github.com/yaadestan/ghessesaz/releases/latest/download'
</script>

<template>
  <p class="actions">
    <a class="button primary" :href="`${FILES}/ghessesaz-windows-setup.exe`"><Download :size="18" aria-hidden="true" />دانلود برنامهٔ ویندوز</a>
    <span class="quiet">ویندوز ۱۰ یا ۱۱، حدود ۹۰ مگابایت. بار اول خودش حدود ۵۵۰ مگابایت مدل هم دانلود می‌کند.</span>
  </p>
</template>
