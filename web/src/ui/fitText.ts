import type { Directive } from 'vue'

const native = CSS.supports('field-sizing', 'content')
const fit = (area: HTMLTextAreaElement) => {
  area.style.blockSize = 'auto'
  area.style.blockSize = `${area.scrollHeight + 2}px`
}

/** A textarea as tall as its text, also in browsers without `field-sizing`. */
export const vFitText: Directive<HTMLTextAreaElement> = {
  mounted(area) {
    if (native) return
    fit(area)
    area.addEventListener('input', () => fit(area))
  },
  updated: (area) => void (native || fit(area)),
}
