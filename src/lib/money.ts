// All money maths happens in whole pence (integers), so totals never pick up
// floating-point errors. The database stores pounds as numeric(12,2).

/** A pounds value from the database (e.g. -3.2 or "12.50") as whole pence. */
export function toPence(amount: number | string): number {
  return Math.round(Number(amount) * 100)
}

/** Whole pence as the pounds value to send to the database. */
export function penceToPounds(pence: number): string {
  const sign = pence < 0 ? '-' : ''
  const abs = Math.abs(Math.trunc(pence))
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/**
 * Parse what was typed in an amount box ("3", "3.2", "3.20", ".5") into
 * positive whole pence, without going through floating point.
 * Returns null for anything else, including 0 and more than 2 decimal places.
 */
export function parseAmountToPence(input: string): number | null {
  const match = input.trim().match(/^(\d*)(?:\.(\d{0,2}))?$/)
  if (!match || (!match[1] && !match[2])) return null
  const pounds = Number(match[1] || '0')
  const pence = Number((match[2] ?? '').padEnd(2, '0'))
  const total = pounds * 100 + pence
  return Number.isSafeInteger(total) && total > 0 ? total : null
}

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

/** "£3.20" / "−£3.20"; with signed, positive values get a "+" too. */
export function formatPence(pence: number, { signed = false } = {}): string {
  const text = gbp.format(Math.abs(pence) / 100)
  if (pence < 0) return `−${text}`
  if (pence > 0 && signed) return `+${text}`
  return text
}

/** Pence for the amount box when editing (e.g. 320 -> "3.20"). */
export function penceToInput(pence: number): string {
  return penceToPounds(Math.abs(pence))
}
