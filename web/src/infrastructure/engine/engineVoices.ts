import type { VoiceFolder } from '@/application/ports'
import { ask } from './engineApi'

/** The folder of voices on this computer («Documents/قصه‌ساز/صداها»), which the local engine reads. */
export class EngineVoices implements VoiceFolder {
  async list() {
    return (await (await ask('voices')).json()) as Awaited<ReturnType<VoiceFolder['list']>>
  }
  async read(path: string) {
    return (await ask(`voices/file?${new URLSearchParams({ path })}`)).arrayBuffer()
  }
  async show() {
    await ask('voices/open', { method: 'POST' })
  }
}
