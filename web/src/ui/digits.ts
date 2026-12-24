/** Numbers as Persian readers write them. */
export const fa = (value: number, minimumIntegerDigits = 1) => value.toLocaleString('fa-IR', { minimumIntegerDigits, maximumFractionDigits: 1 })
