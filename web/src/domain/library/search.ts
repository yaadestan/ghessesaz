import { similarity } from '../text/persian'
import type { Asset, Kind } from './asset'
import { conceptsIn, tellingWords, wordsOf } from './soundWords'

export interface Filter {
  kind?: Kind
  favourite?: boolean
  /** All of them. */
  tags?: readonly string[]
}
export type Order = 'new' | 'used' | 'name' | 'short'

const ORDERS: Record<Order, (a: Asset, b: Asset) => number> = {
  new: (a, b) => b.addedAt - a.addedAt,
  used: (a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0) || b.addedAt - a.addedAt,
  name: (a, b) => a.name.localeCompare(b.name, 'fa'),
  short: (a, b) => a.seconds - b.seconds,
}
const ALIKE = 0.74
const POINTS = { start: 4, tag: 4, inside: 2, meaning: 3, typo: 1.5, creator: 1 }

const known = new WeakMap<Asset, { name: string[]; tags: string[]; creator: string[]; meanings: Set<object> }>()
function read(asset: Asset) {
  const earlier = known.get(asset)
  if (earlier) return earlier
  const found = {
    name: wordsOf(asset.name),
    tags: asset.tags.flatMap(wordsOf),
    creator: wordsOf(asset.credit?.creator ?? ''),
    meanings: new Set<object>([asset.name, ...asset.tags].flatMap(conceptsIn)),
  }
  known.set(asset, found)
  return found
}

/** How well a sound answers one word: by its letters, by its meaning in Persian or English, or with a slip of the finger. */
function points(asset: Asset, word: string, meanings: readonly object[]): number {
  const { name, tags, creator, meanings: own } = read(asset)
  if (tags.includes(word)) return POINTS.tag
  if ([...name, ...tags].some((other) => other.startsWith(word))) return POINTS.start
  if (meanings.some((meaning) => own.has(meaning))) return POINTS.meaning
  if (word.length > 2 && [...name, ...tags].some((other) => other.includes(word))) return POINTS.inside
  if (creator.some((other) => other.startsWith(word))) return POINTS.creator
  return word.length > 3 && [...name, ...tags].some((other) => Math.abs(other.length - word.length) < 3 && similarity(other, word) >= ALIKE) ? POINTS.typo : 0
}

/** The sounds that answer every word of the question, best first; without a question, in the wanted order. */
export function searchAssets(assets: readonly Asset[], query: string, { kind, favourite, tags = [] }: Filter = {}, order: Order = 'new'): Asset[] {
  const left = assets.filter((asset) => (!kind || asset.kind === kind) && (!favourite || asset.favourite) && tags.every((tag) => asset.tags.includes(tag)))
  const words = tellingWords(query)
  if (!words.length) return left.sort(ORDERS[order])
  const phrase = conceptsIn(query)
  const meanings = words.map((word) => [...conceptsIn(word), ...phrase.filter(({ fa, en }) => [...fa, ...en].some((name) => name.includes(' ') && wordsOf(name).includes(word)))])
  return left
    .map((asset) => ({ asset, each: words.map((word, i) => points(asset, word, meanings[i]!)) }))
    .filter(({ each }) => each.every(Boolean))
    .map(({ asset, each }) => ({ asset, score: each.reduce((a, b) => a + b, 0) + Number(asset.favourite) }))
    .sort((a, b) => b.score - a.score || ORDERS[order](a.asset, b.asset))
    .map(({ asset }) => asset)
}

/** The tags in use, most used first. */
export function tagsOf(assets: readonly Asset[]): string[] {
  const count = new Map<string, number>()
  for (const { tags } of assets) for (const tag of tags) count.set(tag, (count.get(tag) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fa')).map(([tag]) => tag)
}
