import type { FoundSound, SoundSource } from '@/application/ports'

const API = 'https://commons.wikimedia.org/w/api.php'
const PAGE = 24
const TRIES = 6
const WAIT = 1200 // ms; its search is often busy and says so
const LONGEST = 600 // seconds
/** Free to use in a story, some with the name of the maker. */
const USABLE = /^(?:CC0|Public domain|PD|CC BY(?:-SA)? )/i
/** Recordings of single words for dictionaries: "LL-Q1860 (eng)-…-rain.wav", "De-Regen.ogg". */
const DICTIONARY = /^(?:LL-Q|[a-z]{2,3}(?:-[a-z]{2,4})?-)|pronunciation/i
const SPOKEN_WORD = /audio file for the|pronunciation of|the word\b/i

interface Answer {
  error?: { code: string }
  query?: {
    pages: {
      pageid: number
      index: number
      title: string
      videoinfo?: { url: string; descriptionurl: string; duration?: number; derivatives?: { src: string; type?: string }[]; extmetadata?: Record<string, { value: string } | undefined> }[]
    }[]
  }
}

/** Their descriptions are pieces of web pages. */
const plain = (html = '') => (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/gu, ' ').trim()

/** Recordings of Wikimedia Commons: no key, and every file says who made it and how it may be used. */
export class WikimediaCommons implements SoundSource {
  async search({ words, page }: Parameters<SoundSource['search']>[0], signal: AbortSignal): Promise<FoundSound[]> {
    const { query } = await this.ask(
      {
        generator: 'search',
        gsrsearch: `${words} filetype:audio -intitle:"LL-Q"`,
        gsrnamespace: '6',
        gsrlimit: `${PAGE}`,
        gsroffset: `${page * PAGE}`,
        prop: 'videoinfo',
        viprop: 'url|extmetadata|derivatives|size',
      },
      signal,
    )
    return (query?.pages ?? [])
      .sort((a, b) => a.index - b.index)
      .flatMap(({ pageid, title, videoinfo }) => {
        const [info] = videoinfo ?? []
        const name = title.replace(/^File:|\.\w+$/g, '')
        const about = info?.extmetadata
        const licence = about?.LicenseShortName?.value ?? ''
        const description = plain(about?.ImageDescription?.value)
        if (SPOKEN_WORD.test(description)) return []
        if (!info || !USABLE.test(licence) || DICTIONARY.test(name) || (info.duration ?? 0) > LONGEST) return []
        // Not every browser plays the original.
        const file = info.derivatives?.find(({ type }) => type === 'audio/mpeg')?.src ?? info.url
        return [{
          id: `commons-${pageid}`,
          name: name.replace(/_/g, ' '),
          about: description,
          seconds: info.duration,
          file,
          credit: { title: name, creator: plain(about?.Artist?.value) || undefined, licence, page: info.descriptionurl },
        }]
      })
  }

  private async ask(question: Record<string, string>, signal: AbortSignal): Promise<Answer> {
    const address = `${API}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...question })}`
    for (let i = 0; i < TRIES; i++) {
      const response = await fetch(address, { signal })
      if (!response.ok && response.status !== 429 && response.status < 500) throw new Error(`Wikimedia Commons: HTTP ${response.status}`)
      const answer = response.ok ? ((await response.json()) as Answer) : { error: { code: 'busy' } }
      if (!answer.error) return answer
      await new Promise((resolve) => setTimeout(resolve, WAIT * (i + 1)))
    }
    throw new Error('Wikimedia Commons الان شلوغ است. کمی بعد دوباره بگرد.')
  }
}
