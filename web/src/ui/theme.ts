import { computed, watchEffect } from 'vue'
import { stored } from './stored'

export type Theme = 'auto' | 'light' | 'dark'

const chosen = stored<{ theme: Theme }>('ghessesaz-look', { theme: 'auto' })

/** As the bar on top; index.html has them too, for before the program runs. */
const GROUND = { light: '#faf7fb', dark: '#19131d' }

/** Light, dark, or as the device is set; style.css has the colours of both. */
export const theme = computed({ get: () => chosen.value.theme, set: (wanted) => (chosen.value.theme = wanted) })

watchEffect(() => {
  if (theme.value === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme.value
  // The frame of the window has the colour of the program inside it, also when that is not the one of the device.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = /dark/.test(meta.media) ? 'dark' : 'light'
    meta.content = GROUND[theme.value === 'auto' ? own : theme.value]
  }
})
