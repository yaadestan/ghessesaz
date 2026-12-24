import type { VoiceLatents } from '@/application/ports'
import type { Samples } from '@/domain/audio/signal'
import { loadAsset } from '../assets'
import { serve } from '../workerRpc'
import { PAUSE, TEMPERATURE } from './settings'

/** Built by browser-engine/build.sh into public/pokka. */
interface Speaker {
  use_gpu(): Promise<string>
  encode_voice(samples: Samples): VoiceLatents
  speak(text: string, voice: VoiceLatents, temperature: number, seed: number, pause: number): Promise<Samples>
}
interface PokkaModule {
  default(options: { module_or_path: string }): Promise<unknown>
  Speaker: new (config: string, weights: Uint8Array, tokenizer: string) => Speaker
}

let ready: Promise<Speaker> | undefined

const loaded = () => ready ?? Promise.reject(new Error('Pokka is not loaded'))

serve({
  prepare(onProgress, base: string) {
    ready ??= (async () => {
      const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
      const pokka: PokkaModule = await import(/* @vite-ignore */ `${base}pokka_browser.js`)
      const [config, tokenizer, weights] = await Promise.all([
        loadAsset('pokkaConfig').then(text),
        loadAsset('pokkaTokenizer').then(text),
        loadAsset('pokkaWeights', onProgress),
        pokka.default({ module_or_path: `${base}pokka_browser_bg.wasm` }),
      ])
      const speaker = new pokka.Speaker(config, weights, tokenizer)
      if ('gpu' in navigator) await speaker.use_gpu().catch((error) => console.warn('Pokka stays on the processor:', error))
      return speaker
    })()
    ready.catch(() => (ready = undefined))
    return ready.then(() => undefined)
  },
  encodeVoice: async (_, clip: Samples) => (await loaded()).encode_voice(clip),
  speak: async (_, text: string, voice: VoiceLatents, seed: number) => (await loaded()).speak(text, voice, TEMPERATURE, seed, PAUSE),
})
