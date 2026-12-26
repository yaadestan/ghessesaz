import type { VoiceFolder } from '@/application/ports'
import { ask, checkVersion } from './engineApi'

const NEEDED = 6

/** The folder of voices on this computer («Documents/قصه‌ساز/صداها»), which the local engine reads. */
export class EngineVoices implements VoiceFolder {
  async list() {
    await checkVersion(NEEDED)
    return (await (await ask('voices')).json()) as Awaited<ReturnType<VoiceFolder['list']>>
  }
  async read(path: string) {
    return (await ask(`voices/file?${new URLSearchParams({ path })}`)).arrayBuffer()
  }
  async show() {
    await checkVersion(NEEDED)
    await ask('voices/open', { method: 'POST' })
  }
}
