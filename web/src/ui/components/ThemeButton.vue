<script setup lang="ts">
import { Moon, Sun, SunMoon } from '@lucide/vue'
import { openMenu } from '../menu/menu'
import { theme, type Theme } from '../theme'

const THEMES = { auto: ['مثل دستگاه من', SunMoon], light: ['روشن', Sun], dark: ['تاریک', Moon] } as const
const open = (event: MouseEvent) =>
  openMenu(event, 'رنگ برنامه', [{ items: (Object.keys(THEMES) as Theme[]).map((id) => ({ name: THEMES[id][0], icon: THEMES[id][1], checked: theme.value === id, run: () => (theme.value = id) })) }])
</script>

<template>
  <button type="button" class="icon" aria-haspopup="menu" aria-label="رنگ برنامه: روشن یا تاریک" title="روشن یا تاریک" @click="open"><component :is="THEMES[theme][1]" :size="20" aria-hidden="true" /></button>
</template>
