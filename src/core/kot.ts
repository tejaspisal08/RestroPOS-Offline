// Kitchen order ticket: what to cook for which table. No prices; big, plain text.
import { gramsText } from './format'
import type { OrderLine } from './types'

export function kotText(opts: { table: string; number: number; lines: OrderLine[]; at: Date; width: 32 | 48 }): string {
  const { table, number, lines, at, width } = opts
  const rule = '-'.repeat(width)
  const out = [
    `KOT ${number}  ${table}`.slice(0, width),
    at.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
    rule,
  ]
  for (const l of lines) {
    const qty = l.sellBy === 'weight' ? gramsText(l.quantity) : `${l.quantity} x`
    const name = l.portionLabel ? `${l.name} (${l.portionLabel})` : l.name
    out.push(`${qty} ${name}`.slice(0, width))
  }
  out.push(rule)
  return out.join('\n')
}
