// All money is integer paise (₹1 = 100). Never store or add rupees as floats.

export type Paise = number

/** n / d rounded to the nearest integer, ties to even (banker's rounding). n, d integers, d > 0. */
export function divRoundHalfEven(n: number, d: number): number {
  if (d <= 0 || !Number.isInteger(n) || !Number.isInteger(d)) throw new Error('divRoundHalfEven needs integers and d > 0')
  const q = Math.floor(n / d)
  const r = n - q * d // 0 <= r < d
  if (r * 2 < d) return q
  if (r * 2 > d) return q + 1
  return q % 2 === 0 ? q : q + 1
}

/** n / d rounded to the nearest integer, ties away from zero (₹0.50 → ₹1, the usual bill round-off). */
export function divRoundHalfUp(n: number, d: number): number {
  if (d <= 0) throw new Error('d must be > 0')
  const sign = n < 0 ? -1 : 1
  const a = Math.abs(n)
  return sign * Math.floor((a * 2 + d) / (2 * d))
}

/** "₹1,23,456.50" (Indian digit grouping). */
export function formatRupees(paise: Paise, opts: { symbol?: boolean; decimals?: boolean } = {}): string {
  const { symbol = true, decimals = true } = opts
  const neg = paise < 0
  const abs = Math.abs(paise)
  const rupees = Math.floor(abs / 100)
  const p = abs % 100
  const grouped = rupees.toLocaleString('en-IN')
  const text = decimals ? `${grouped}.${String(p).padStart(2, '0')}` : grouped
  return `${neg ? '-' : ''}${symbol ? '₹' : ''}${text}`
}

/** Parse what a cashier types ("120", "120.5", "1,200.50") into paise; null if invalid. */
export function parseRupees(input: string): Paise | null {
  const s = input.replace(/[,₹\s]/g, '')
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  const [r, p = ''] = s.split('.')
  return Number(r) * 100 + Number(p.padEnd(2, '0'))
}
