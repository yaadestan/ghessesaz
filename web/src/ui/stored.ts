import { ref, watch, type Ref } from 'vue'

/** A value that stays in this browser. New fields of an object get the value they have in `fallback`. */
export function stored<T extends object>(key: string, fallback: T): Ref<T> {
  let saved: Partial<T> = {}
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>
  } catch {
    // A broken entry counts as none.
  }
  const value = ref({ ...structuredClone(fallback), ...saved }) as Ref<T>
  watch(value, (now) => localStorage.setItem(key, JSON.stringify(now)), { deep: true })
  return value
}
