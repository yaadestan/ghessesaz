import type { FoundSound, SoundSource } from '@/application/ports'
import type { Kind } from '@/domain/library/asset'

const API = 'https://freesound.org/apiv2/search/text/'
const PAGE = 24
const LENGTHS: Record<Kind, string> = { voice: '[2 TO 60]', effect: '[0 TO 15]', ambience: '[10 TO 300]', music: '[10 TO 600]' }
const LICENCES: readonly [RegExp, string][] = [
  [/publicdomain\/zero/, 'CC0'],
  [/licenses\/by\//, 'CC BY'],
]

interface Answer {
  results: { id: number; name: string; username: string; license: string; duration: number; tags: string[]; url: string; previews: Record<string, string> }[]
}

/** Freesound, asked with the user's own free key. Only sounds that a story may use, also one that is sold. */
export class Freesound implements SoundSource {
  constructor(private readonly key: string) {}

  async search({ words, kind, page }: Parameters<SoundSource['search']>[0], signal: AbortSignal): Promise<FoundSound[]> {
    const question = new URLSearchParams({
      query: words,
      token: this.key,
      page: `${page + 1}`,
      page_size: `${PAGE}`,
      fields: 'id,name,username,license,duration,tags,url,previews',
      filter: `license:("Creative Commons 0" OR "Attribution")${kind ? ` duration:${LENGTHS[kind]}` : ''}`,
    })
    const response = await fetch(`${API}?${question}`, { signal })
    if (response.status === 401) throw new Error('Freesound این کلید را نشناخت.')
    if (response.status === 404) return [] // after the last page
    if (!response.ok) throw new Error(`Freesound: HTTP ${response.status}`)
    return ((await response.json()) as Answer).results.flatMap(({ id, name, username, license, duration, tags, url, previews }) => {
      const licence = LICENCES.find(([address]) => address.test(license))?.[1]
      const file = previews['preview-hq-mp3']
      if (!licence || !file) return []
      return [{ id: `freesound-${id}`, name: name.replace(/\.(?:wav|mp3|ogg|flac|aiff?)$/i, '').replace(/_/g, ' '), about: tags.join(' '), seconds: duration, file, credit: { title: name, creator: username, licence, page: url } }]
    })
  }
}
