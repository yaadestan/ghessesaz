import { nextTick } from 'vue'
import { useDesk } from '../stores/desk'

/** Puts the cursor in the words of a line. */
export async function editLine(id: string) {
  const desk = useDesk()
  desk.pane = 'script'
  desk.choose(id, true)
  await nextTick()
  document.querySelector<HTMLElement>(`#line-${CSS.escape(id)} [role='textbox']`)?.focus()
}
