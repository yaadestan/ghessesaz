import { shallowRef, type Component } from 'vue'

export interface Item {
  name: string
  icon?: Component
  /** The keys that do the same. */
  keys?: string
  /** Set for one of several choices. */
  checked?: boolean
  /** It takes something away. */
  bad?: boolean
  disabled?: boolean
  run?(): unknown
  /** Opens these in place of the menu. */
  sections?: () => Section[]
}
export interface Section {
  title?: string
  /** Side by side, as icons. */
  row?: boolean
  items: readonly Item[]
}

/** Where a menu opens. */
interface Spot {
  x: number
  y: number
  /** The colour of what was clicked, for a character its own. */
  ink?: string
  /** Opened with the keyboard, which then needs to see where it is. */
  keyed?: boolean
}
interface Menu extends Spot {
  title: string
  sections: Section[]
  /** Where the keyboard was, to go back there. */
  from: Element | null
}

/** The menu on screen; ContextMenu.vue shows it. */
export const menu = shallowRef<Menu>()

/** At the pointer, or under the button or the line that asked for a menu. The browser's own menu stays away. */
export function spotOf(event: Event): Spot {
  event.preventDefault()
  event.stopPropagation()
  const { clientX = 0, clientY = 0 } = event as Partial<MouseEvent>
  const target = event.currentTarget as Element
  const box = target.getBoundingClientRect()
  const pointed = event.type === 'contextmenu' && (clientX || clientY)
  return { x: pointed ? clientX : box.right, y: pointed ? clientY : box.bottom + 4, ink: getComputedStyle(target).getPropertyValue('--voice'), keyed: !clientX && !clientY }
}

export function openMenu(where: Event | Spot, title: string, sections: Section[]) {
  menu.value = {
    ...(where instanceof Event ? spotOf(where) : where),
    title,
    sections: sections.filter(({ items }) => items.length),
    from: document.activeElement,
  }
}

/** Items that are only there when they make sense. */
export const when = (condition: unknown, ...items: Item[]): Item[] => (condition ? items : [])
