/** Numbers as Persian readers write them. */
export const fa = (value: number, minimumIntegerDigits = 1) => value.toLocaleString('fa-IR', { minimumIntegerDigits, maximumFractionDigits: 1 })
export const clock = (seconds: number) => `${fa(Math.floor(seconds / 60))}:${fa(Math.floor(seconds % 60), 2)}`
/** To the hundredth, for what is set by hand. */
export const exact = (value: number) => value.toLocaleString('fa-IR', { maximumFractionDigits: 2 })
/** The number somebody wrote, in Persian, Arabic or Latin digits, with any decimal mark. */
export function numberIn(text: string): number | undefined {
  const latin = text.replace(/[۰-۹٠-٩]/gu, (digit) => String(digit.charCodeAt(0) & 15)).replace(/[٫،,/]/gu, '.').replace(/[^\d.]/gu, '')
  return /\d/u.test(latin) && Number.isFinite(Number(latin)) ? Number(latin) : undefined
}
