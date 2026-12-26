/** Persian text rules shared by every context: one spelling of each letter, spoken numbers, and comparison of two texts. */

const ZWNJ = '\u200c'
const VARIANTS: Record<string, string> = { ي: 'ی', ى: 'ی', ك: 'ک', ة: 'ه', ە: 'ه', ہ: 'ه', ھ: 'ه', ـ: '', '\u200e': '', '\u200f': '', '\ufeff': '', '\u00a0': ' ' }
const MARKS = /[\u064b-\u0652\u0654\u0670]/g

const ONES = ['صفر', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده']
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود']
const HUNDREDS = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد']
const SCALES: [number, string][] = [
  [1e9, 'میلیارد'],
  [1e6, 'میلیون'],
  [1e3, 'هزار'],
]

/** «سلاااام» is «سلام», and «سلاـــم» is a way to write it. */
const DRAWN = /(\p{L})\1{2,}/gu

/** One code point for each letter, ASCII digits, tidy spaces. Line breaks stay. */
export function normalizeCharacters(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/([اآوی])ـ{2,}/gu, '$1$1$1')
    .replace(/./gu, (c) => VARIANTS[c] ?? c)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/(?<=\d)٫(?=\d)/g, '.')
    .replace(/\u200c{2,}/g, ZWNJ)
    .replace(/[ \t]+/g, ' ')
}

/** 0 to 999,999,999,999 as words. */
export function cardinal(n: number): string {
  if (n < 20) return ONES[n]!
  const parts: string[] = []
  for (const [size, name] of SCALES) {
    const count = Math.floor(n / size)
    if (count) parts.push(count === 1 && size === 1e3 ? name : `${cardinal(count)} ${name}`)
    n %= size
  }
  if (n >= 100) parts.push(HUNDREDS[Math.floor(n / 100)]!)
  n %= 100
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]!)
    n %= 10
  }
  if (n > 0) parts.push(ONES[n]!)
  return parts.join(' و ')
}

/** «دو و نیم», «سه ممیز بیست و پنج», «یک ممیز صفر پنج» */
function decimal(whole: string, part: string): string {
  if (part === '5') return whole === '0' ? 'نیم' : `${cardinal(Number(whole))} و نیم`
  return [cardinal(Number(whole)), 'ممیز', ...part.match(/^0*(?=\d)/)![0].split('').map(() => ONES[0]!), cardinal(Number(part))].join(' ')
}

/** «سوم», «سی‌ام», «بیست و یکم» */
const ordinal = (n: number) => (/سی$/u.test(cardinal(n)) ? `${cardinal(n)}${ZWNJ}ام` : `${cardinal(n).replace(/سه$/u, 'سو')}م`)
const ORDINAL = /(?<![\d.٫,٬])(\d{1,12})(?:[\u200c ]?(ام|مین)|\u200c?(م))(?![\p{L}\p{M}])/gu
const byDigits = (digits: string) => digits.split('').map((digit) => ONES[Number(digit)]!).join(' ')
/** A telephone or a card number is said digit by digit. */
const isCode = (digits: string) => /^0\d{2,}$|^\d{13,}$/u.test(digits)

/** What the speech model should read: it has no number rules for Persian. */
export function spokenNumbers(text: string): string {
  return text.replace(ORDINAL, (_, digits: string, long = '') => ordinal(Number(digits)) + (long === 'مین' ? 'ین' : '')).replace(/(?<![\d.])(\d{1,12})[.٫](\d{1,6})(?![\d]|\.\d)/g, (_, whole: string, part: string) => decimal(whole, part)).replace(/\d{1,3}(?:[,٬]\d{3})+|\d+/g, (digits) => isCode(digits) ? byDigits(digits) : cardinal(Number(digits.replace(/[,٬]/g, ''))))
}

/** The same for all ways to write one name: with a space, a half-space or none, and with letters of another keyboard. */
export const foldName = (name: string) => name.replace(/[\u200c\u064b-\u0652\s]/gu, '').replace(/[يى]/gu, 'ی').replace(/ك/gu, 'ک').replace(/[أإآ]/gu, 'ا').replace(/ۀ|هٔ/gu, 'ه')

/** Only the letters, without vowel marks, spaces and punctuation: what a recogniser can be expected to agree on. */
export function letters(text: string): string {
  return spokenNumbers(normalizeCharacters(text))
    .replace(MARKS, '')
    .replace(/أ|إ/g, 'ا')
    .replace(/آا{2,}/gu, 'آ')
    .replace(DRAWN, '$1')
    .replace(/[^\p{L}]/gu, '')
}

/** 1 for the same letters, 0 for nothing in common (normalised edit distance). */
export function similarity(a: string, b: string): number {
  const x = letters(a)
  const y = letters(b)
  if (!x.length || !y.length) return x === y ? 1 : 0
  let row = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const next = [i]
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1))
    }
    row = next
  }
  return 1 - row[y.length]! / Math.max(x.length, y.length)
}
