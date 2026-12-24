import { defineStore } from 'pinia'
import { ref } from 'vue'

/** Which sound of the story is open in the editor: a clip, a background, or the music of a place. */
export const useSoundEditor = defineStore('soundEditor', () => {
  const id = ref<string>()
  return { id, open: (sound: string) => (id.value = sound), close: () => (id.value = undefined) }
})
