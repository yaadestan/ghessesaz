import { computed, watchEffect } from 'vue'
import { stored } from './stored'

export type Theme = 'auto' | 'light' | 'dark'

const chosen = stored<{ theme: Theme }>('ghessesaz-look', { theme: 'auto' })

/** Light, dark, or as the device is set; style.css has the colours of both. */
export const theme = computed({ get: () => chosen.value.theme, set: (wanted) => (chosen.value.theme = wanted) })

watchEffect(() => {
  if (theme.value === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme.value
})
