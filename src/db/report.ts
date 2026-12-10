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
