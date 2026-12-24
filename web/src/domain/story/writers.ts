/** Services that write scripts with the user's own key. All of them speak the chat API that OpenAI introduced. */
export const WRITERS = {
  gemini: { name: 'Gemini', address: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey', likes: /gemini.*flash-latest$/ },
  openai: { name: 'OpenAI', address: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys', likes: /^gpt-[\d.]+$/ },
  openrouter: { name: 'OpenRouter', address: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/keys', likes: /gemini.*flash/ },
  local: { name: 'مدل روی کامپیوتر خودم (Ollama)', address: 'http://127.0.0.1:11434/v1', keys: '', likes: /gemma|qwen/ },
  other: { name: 'سرویس دیگر، سازگار با OpenAI', address: '', keys: '', likes: /./ },
} as const
export type Writer = keyof typeof WRITERS
export const WRITER_IDS = Object.keys(WRITERS) as Writer[]

const NOT_FOR_TEXT = /embed|whisper|tts|audio|speech|transcri|realtime|image|imagen|veo|sora|dall-e|moderation|rerank|live|robotics|lyria/i

/** The models that can write, by name; an account lists many that cannot. */
export const writingModels = (ids: readonly string[]) => ids.map((id) => id.replace(/^models\//, '')).filter((id) => !NOT_FOR_TEXT.test(id)).sort((a, b) => a.localeCompare(b))
/** The one to begin with: the newest of the kind that suits, else the first. */
export const firstChoice = (writer: Writer, models: readonly string[]) => models.findLast((id) => WRITERS[writer].likes.test(id)) ?? models[0] ?? ''
