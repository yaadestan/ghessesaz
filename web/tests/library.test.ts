import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { actorsOf } from '@/domain/library/actor'
import { creditLine, guessKind, guessTags, isFree, tidyTags, type Asset } from '@/domain/library/asset'
import { searchAssets, tagsOf } from '@/domain/library/search'
import { inEnglish } from '@/domain/library/soundWords'
import { voicesIn } from '@/domain/library/voiceFolder'

const asset = (name: string, by: Partial<Asset> = {}): Asset => ({ id: name, kind: 'effect', name, tags: [], seconds: 2, favourite: false, addedAt: 0, ...by })
const all = [
  asset('Heavy rain on a roof', { kind: 'ambience', seconds: 40, addedAt: 3 }),
  asset('در زدن محکم', { tags: ['خانه'], addedAt: 2 }),
  asset('قارقار کلاغ', { tags: ['پرنده'], favourite: true, addedAt: 1 }),
  asset('لالایی پیانو', { kind: 'music', tags: ['آرام'] }),
]
const names = (query: string, ...rest: [] | [Parameters<typeof searchAssets>[2]]) => searchAssets(all, query, ...rest).map(({ name }) => name)

it('a sound is found by its meaning in both languages, by its tags and in spite of a slip', () => {
  expect(names('صدای بارون')).toEqual(['Heavy rain on a roof'])
  expect(names('knock')).toEqual(['در زدن محکم'])
  expect(names('crow')).toEqual(['قارقار کلاغ'])
  expect(names('پرنده')).toEqual(['قارقار کلاغ'])
  expect(names('كلاغ')).toEqual(['قارقار کلاغ'])
  expect(names('لالاییی')).toEqual(['لالایی پیانو'])
  expect(names('در زدن')).toEqual(['در زدن محکم'])
  expect(names('باران پیانو')).toEqual([])
})

it('filters narrow the library, and without a question the newest comes first', () => {
  expect(names('', { kind: 'music' })).toEqual(['لالایی پیانو'])
  expect(names('', { favourite: true })).toEqual(['قارقار کلاغ'])
  expect(names('', { tags: ['خانه'] })).toEqual(['در زدن محکم'])
  expect(names('')[0]).toBe('Heavy rain on a roof')
  expect(tagsOf([...all, asset('x', { tags: ['آرام'] })])[0]).toBe('آرام')
})

it('Persian questions go to English libraries in English', () => {
  expect(inEnglish('صدای باران')).toBe('rain')
  expect(inEnglish('در زدن')).toBe('knock')
  expect(inEnglish('wooden door')).toBe('wooden door')
  expect(inEnglish('قصه')).toBe('')
})

it('a new sound gets its kind and its tags from its name', () => {
  expect(guessKind('Piano lullaby', 90)).toBe('music')
  expect(guessKind('forest morning', 60)).toBe('ambience')
  expect(guessKind('در زدن', 2)).toBe('effect')
  expect(guessTags('Birds in the forest')).toEqual(['جنگل', 'پرنده'])
  expect(tidyTags([' #شب ', 'شب', ''])).toEqual(['شب'])
})

it('says who made a sound', () => {
  expect(isFree({ title: 'x', licence: 'CC0' }) && isFree({ title: 'x', licence: 'Public domain' })).toBe(true)
  expect(isFree({ title: 'x', licence: 'CC BY 4.0' })).toBe(false)
  expect(creditLine({ title: 'Rain', creator: 'Ali', licence: 'CC BY 4.0', page: 'https://x' })).toBe('«Rain»، از Ali، CC BY 4.0، https://x')
})

it('a kept character has the newest clip of each mood, without spare ones', () => {
  const clip = (name: string, mood: Asset['mood'], addedAt: number, id = 'v1', by: object = {}) => asset(name, { kind: 'voice', mood, addedAt, actor: { id, name: 'راوی', source: 'elevenlabs', ...by } })
  const actors = actorsOf([clip('old', 'neutral', 1), clip('new', 'neutral', 3), clip('sad', 'sad', 2), clip('spare', 'neutral', 9, 'v1', { spare: true }), clip('other', 'neutral', 5, 'v2'), clip('no calm clip', 'sad', 7, 'v3'), asset('rain')])
  expect(actors.map(({ id }) => id)).toEqual(['v2', 'v1'])
  expect(actors[1]!.clips.map(({ name }) => name).sort()).toEqual(['new', 'sad'])
})

it('a folder for each voice and a file for each mood become voices', () => {
  const found = (...paths: string[]) => voicesIn(paths.map((path) => ({ path, file: path })))
  const { voices, others } = found('صداها/سارا/خوشحال.mp3', 'صداها/سارا/معمولی.mp3', 'صداها/سارا/خوشحال ۲.mp3', 'Voices/Ali/Neutral.WAV', 'Voices/Ali/sad (2).wav', 'صداها/باران.mp3', 'افکت/خنده بچه.mp3')
  expect(voices.map(({ name }) => name).toSorted()).toEqual(['Ali', 'سارا'])
  expect(voices.find(({ name }) => name === 'سارا')!.clips.map(({ mood, nth }) => `${mood}${nth}`).toSorted()).toEqual(['happy0', 'happy1', 'neutral0'])
  expect(others.map(({ path }) => path).toSorted()).toEqual(['افکت/خنده بچه.mp3', 'صداها/باران.mp3'])
  // The mood as a folder, or behind the name
  expect(found('سارا/غمگین/a.mp3', 'سارا/معمولی/b.mp3').voices[0]!.clips).toHaveLength(2)
  expect(found('همه/سارا - هیجان‌زده.mp3', 'همه/سارا - معمولی.mp3').voices[0]).toMatchObject({ name: 'سارا', clips: [{ mood: 'neutral' }, { mood: 'excited' }] })
  // Without a calm clip the nearest one speaks for it; a lone sound with the name of a mood is no voice.
  expect(found('سارا/عصبانی.mp3', 'سارا/آرام.mp3').voices[0]!.clips.find(({ mood }) => mood === 'neutral')!.path).toBe('سارا/آرام.mp3')
  expect(found('آهنگ/شاد.mp3').voices).toEqual([])
})
