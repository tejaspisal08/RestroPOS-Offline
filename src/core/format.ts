import { formatRupees } from './money'
import type { Item } from './types'

/** 250 → "250 g", 1500 → "1.5 kg" */
export const gramsText = (g: number): string => (g >= 1000 ? `${(g / 1000).toFixed(3).replace(/\.?0+$/, '')} kg` : `${g} g`)

/** How an item's price shows on its tile: "₹20", "₹480/kg", "Half ₹90 · Full ₹160" */
export function priceLabel(item: Item): string {
  const r = (p: number) => formatRupees(p, { decimals: p % 100 !== 0 })
  if (item.sellBy === 'portion') return (item.portions ?? []).map((p) => `${p.label} ${r(p.price)}`).join(' · ')
  return item.sellBy === 'weight' ? `${r(item.price)}/kg` : r(item.price)
}

/** The calendar day in India (UTC+5:30) as YYYY-MM-DD, whatever the device's time zone */
export const istDay = (at: Date): string => new Date(at.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10)

/** Local dates as used by <input type="date"> */
export const dayInput = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const dayStart = (s: string): Date => new Date(`${s}T00:00:00`)
export const nextDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
