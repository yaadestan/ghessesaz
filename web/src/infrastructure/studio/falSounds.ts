import type { SoundGenerator, SoundRequest } from '@/application/ports'
import { RATE, type Samples } from '@/domain/audio/signal'

const MODELS = 'https://fal.run/fal-ai/stable-audio-3/small'
const LIMITS = { shortest: 1, longest: 120 } // seconds

/** Stable Audio 3 Small at fal.ai, called straight from the page with the user's own key. The key goes nowhere else. */
export class FalSounds implements SoundGenerator {
  constructor(
    private readonly key: string,
    private readonly decode: (file: ArrayBuffer) => Promise<Samples>,
  ) {}

  async generate({ kind, prompt, seconds }: SoundRequest): Promise<Samples> {
    const response = await fetch(`${MODELS}/${kind === 'music' ? 'music' : 'sfx'}/text-to-audio`, {
      method: 'POST',
      headers: { authorization: `Key ${this.key}`, 'content-type': 'application/json' },
      // With sync_mode the sound itself is in the answer, and fal.ai does not keep it.
      body: JSON.stringify({ prompt, duration: Math.max(LIMITS.shortest, Math.min(LIMITS.longest, Math.ceil(seconds))), output_format: 'mp3', sync_mode: true }),
    })
    const answer = (await response.json().catch(() => ({}))) as { audio?: { url: string }; detail?: unknown }
    if (!response.ok || !answer.audio) throw new Error(`fal.ai: ${typeof answer.detail === 'string' ? answer.detail : `HTTP ${response.status}`}`)
    const sound = await this.decode(await (await fetch(answer.audio.url)).arrayBuffer())
    return sound.slice(0, Math.round(seconds * RATE))
  }
}
