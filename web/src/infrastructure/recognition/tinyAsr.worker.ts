import { concat, silence, type Samples } from '@/domain/audio/signal'
import type { HeardWord } from '@/domain/text/passage'
import { gunzip, loadAsset } from '../assets'
import { serve } from '../workerRpc'
import { to16k } from './resample'

/** The C API of TinyASR (include/tinyasr.h) as its WebAssembly build exports it; pointers are numbers. */
interface TinyAsr {
  memory: WebAssembly.Memory
  tinyasr_alloc(size: number): number
  tinyasr_dealloc(pointer: number, size: number): void
  tinyasr_load(asr: number, asrSize: number, vad: number, vadSize: number, error: number, errorSize: number): number
  tinyasr_file_new(models: number, language: number, beam: number, error: number, errorSize: number): number
  tinyasr_file_push(file: number, pcm: number, count: number): void
  tinyasr_file_finish(file: number): void
  tinyasr_file_next(file: number): number
  tinyasr_file_free(file: number): void
}

const ERROR_SIZE = 512
const LANGUAGE = 'fa'
const LEAD = 0.3 // seconds of silence that help it to catch the first word
let ready: Promise<{ api: TinyAsr; models: number }> | undefined

const bytesAt = (api: TinyAsr) => new Uint8Array(api.memory.buffer)

function textAt(api: TinyAsr, pointer: number): string {
  const memory = bytesAt(api)
  return new TextDecoder().decode(memory.slice(pointer, memory.indexOf(0, pointer)))
}

/** Copies bytes into the module for the time of one call. */
function lend<T>(api: TinyAsr, bytes: Uint8Array, use: (pointer: number) => T): T {
  const pointer = api.tinyasr_alloc(bytes.length)
  bytesAt(api).set(bytes, pointer)
  try {
    return use(pointer)
  } finally {
    api.tinyasr_dealloc(pointer, bytes.length)
  }
}

/** Runs a constructor of the API that returns null and a message when it fails. */
const checked = (api: TinyAsr, make: (error: number) => number) =>
  lend(api, new Uint8Array(ERROR_SIZE), (error) => {
    const made = make(error)
    if (!made) throw new Error(`TinyASR: ${textAt(api, error)}`)
    return made
  })

serve({
  prepare(onProgress) {
    ready ??= (async () => {
      const [code, model, vad] = await Promise.all([
        loadAsset('asrCode'),
        loadAsset('asrModel', onProgress).then(gunzip),
        loadAsset('asrVoiceActivity').then(gunzip),
      ])
      const { instance } = await WebAssembly.instantiate(code, { env: { now: () => performance.now() / 1000 } })
      const api = instance.exports as unknown as TinyAsr
      const models = lend(api, model, (m) => lend(api, vad, (v) => checked(api, (e) => api.tinyasr_load(m, model.length, v, vad.length, e, ERROR_SIZE))))
      return { api, models }
    })()
    ready.catch(() => (ready = undefined)) // a failed download may be tried again
    return ready.then(() => undefined)
  },

  async words(_, sound: Samples): Promise<HeardWord[]> {
    if (!ready) throw new Error('TinyASR is not loaded')
    const { api, models } = await ready
    const pcm = to16k(concat([silence(LEAD), sound, silence(0.5)]))
    const file = lend(api, new TextEncoder().encode(`${LANGUAGE}\0`), (language) => checked(api, (e) => api.tinyasr_file_new(models, language, 0, e, ERROR_SIZE)))
    try {
      lend(api, new Uint8Array(pcm.buffer), (pointer) => api.tinyasr_file_push(file, pointer, pcm.length))
      api.tinyasr_file_finish(file)
      const words: HeardWord[] = []
      for (let piece = api.tinyasr_file_next(file); piece; piece = api.tinyasr_file_next(file)) words.push(...JSON.parse(textAt(api, piece)))
      return words.map(({ text, start, end }) => ({ text: text.trim(), start: Math.max(0, start - LEAD), end: end - LEAD }))
    } finally {
      api.tinyasr_file_free(file)
    }
  },
})
