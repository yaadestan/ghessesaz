import type { FoundSound, SoundSource } from '@/application/ports'

const HOME = 'https://huggingface.co'
const PLACE = 'kyutai/tts-voices'
const FOLDER = 'voice-donations'
const PAGE = 24

/** Voices of volunteers who gave them to be copied by speech models (Kyutai, CC0). They speak other languages, so in Persian they may have an accent. */
export class DonatedVoices implements SoundSource {
  private files?: Promise<string[]>

  async search({ page }: Parameters<SoundSource['search']>[0], signal: AbortSignal): Promise<FoundSound[]> {
    // The list is asked for every time the program starts: a volunteer may have taken a voice back.
    this.files ??= this.list(signal)
    this.files.catch(() => (this.files = undefined))
    return (await this.files).slice(page * PAGE, (page + 1) * PAGE).map((path) => {
      const name = path.slice(FOLDER.length + 1).replace('_enhanced.wav', '')
      return {
        id: `kyutai-${name}`,
        name: `صدای اهدایی ${name}`,
        about: '',
        file: `${HOME}/${PLACE}/resolve/main/${path}`,
        credit: { title: `Voice ${name}`, creator: 'Kyutai voice donation', licence: 'CC0', page: `${HOME}/${PLACE}` },
      }
    })
  }

  private async list(signal: AbortSignal): Promise<string[]> {
    const response = await fetch(`${HOME}/api/models/${PLACE}/tree/main/${FOLDER}?limit=1000`, { signal })
    if (!response.ok) throw new Error(`Hugging Face: HTTP ${response.status}`)
    return ((await response.json()) as { path: string }[]).map(({ path }) => path).filter((path) => path.endsWith('_enhanced.wav'))
  }
}
