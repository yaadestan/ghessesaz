import { shallowRef } from 'vue'

interface Question {
  title: string
  detail?: string
  action: string
  /** Set when a text is wanted; its first value. */
  text?: string
  answer(reply: string | undefined): void
}

/** The question on screen; AskDialog.vue shows it. */
export const question = shallowRef<Question>()

const ask = (wanted: Omit<Question, 'answer'>) =>
  new Promise<string | undefined>((resolve) => {
    question.value = { ...wanted, answer: (reply) => ((question.value = undefined), resolve(reply)) }
  })

export const askText = async (title: string, action: string, text = '', detail?: string) => (await ask({ title, action, text, detail }))?.trim() || undefined
export const confirmed = async (title: string, action: string, detail?: string) => (await ask({ title, action, detail })) !== undefined
