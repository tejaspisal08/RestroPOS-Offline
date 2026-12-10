import type { Paise } from '../core/money'
import type { Bill, PaymentMode } from '../core/types'

export interface DayReport {
  bills: number
  cancelled: number
  total: Paise
  discount: Paise
  tax: Paise
  byMode: Record<PaymentMode, Paise>
  /** `key` is item + size: two items may share a name (one renamed later) */
  items: { key: string; name: string; sellBy: string; quantity: number; amount: Paise }[]
}

/** Totals for a set of bills. Cancelled bills are counted but not added to sales. */
export function summarise(bills: Bill[]): DayReport {
  const byMode: Record<PaymentMode, Paise> = { cash: 0, upi: 0, card: 0, credit: 0 }
  const items = new Map<string, DayReport['items'][number]>()
  let total = 0, discount = 0, tax = 0, count = 0, cancelled = 0
  for (const b of bills) {
    if (b.status === 'cancelled') {
      cancelled++
      continue
    }
    count++
    total += b.totals.total
    discount += b.totals.discount
    tax += b.totals.cgst + b.totals.sgst
    for (const p of b.payments) byMode[p.mode] += p.amount
    for (const l of b.lines) {
      const key = `${l.itemId}|${l.portionLabel ?? ''}`
      const name = l.portionLabel ? `${l.name} (${l.portionLabel})` : l.name
      const row = items.get(key) ?? { key, name, sellBy: l.sellBy, quantity: 0, amount: 0 }
      row.quantity += l.quantity
      row.amount += l.total
      items.set(key, row)
    }
  }
  return {
    bills: count, cancelled, total, discount, tax, byMode,
    items: [...items.values()].sort((a, b) => b.amount - a.amount),
  }
}

/** One bar of the sales chart: a day (or a month, for long ranges) and its paid sales */
export interface SalesBucket {
  /** YYYY-MM-DD for a day, YYYY-MM for a month (device's local calendar, as the report's dates) */
  key: string
  start: Date
  total: Paise
  bills: number
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

/** Ranges longer than this show one bar per month instead of per day */
export const MAX_DAILY_BARS = 62

/**
 * Paid sales per day from `start` (inclusive) to `end` (exclusive), every day present even
 * with no sales; per month instead when the range has more than MAX_DAILY_BARS days.
 * Cancelled bills are left out, as in summarise().
 */
export function salesBuckets(bills: Bill[], start: Date, end: Date): { by: 'day' | 'month'; buckets: SalesBucket[] } {
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000)
  const by = days > MAX_DAILY_BARS ? 'month' : 'day'
  const keyOf = by === 'day' ? dayKey : monthKey
  const buckets = new Map<string, SalesBucket>()
  for (let d = new Date(start); d < end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const key = keyOf(d)
    if (!buckets.has(key)) buckets.set(key, { key, start: by === 'day' ? d : new Date(d.getFullYear(), d.getMonth(), 1), total: 0, bills: 0 })
  }
  for (const b of bills) {
    if (b.status === 'cancelled') continue
    const bucket = buckets.get(keyOf(new Date(b.createdAt)))
    if (!bucket) continue
    bucket.total += b.totals.total
    bucket.bills++
  }
  return { by, buckets: [...buckets.values()] }
}
