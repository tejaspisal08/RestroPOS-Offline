// Editing a bill that is being made: the counter bill and running table bills use the
// same rules. Pure functions returning new values.
import type { Discount } from './billing'
import type { CartLine, OrderLine } from './types'

export interface Ticket {
  lines: OrderLine[]
  discount: Discount
}

export const emptyTicket = (): Ticket => ({ lines: [], discount: null })

/** Same piece/portion item again: one more of it. Weighed items stay separate lines. */
export function addLine(t: Ticket, line: Omit<CartLine, 'key'>, key: string): Ticket {
  const same =
    line.sellBy !== 'weight' &&
    t.lines.find((l) => l.itemId === line.itemId && l.portionLabel === line.portionLabel && l.unitPrice === line.unitPrice)
  if (same) return { ...t, lines: t.lines.map((l) => (l === same ? { ...l, quantity: l.quantity + line.quantity } : l)) }
  return { ...t, lines: [...t.lines, { ...line, key }] }
}

/** 0 or less removes the line. The kitchen count never exceeds what is on the bill. */
export function setQuantity(t: Ticket, key: string, quantity: number): Ticket {
  if (quantity <= 0) return removeLine(t, key)
  return { ...t, lines: t.lines.map((l) => (l.key === key ? { ...l, quantity, sent: l.sent === undefined ? undefined : Math.min(l.sent, quantity) } : l)) }
}

export function removeLine(t: Ticket, key: string): Ticket {
  return { ...t, lines: t.lines.filter((l) => l.key !== key) }
}

/** What the kitchen hasn't been told about yet (for the next KOT). */
export function kitchenDelta(t: Ticket): OrderLine[] {
  return t.lines
    .map((l) => ({ ...l, quantity: l.quantity - (l.sent ?? 0) }))
    .filter((l) => l.quantity > 0)
}

/** After a KOT is printed: everything on the bill is now with the kitchen. */
export function markAllSent(t: Ticket): Ticket {
  return { ...t, lines: t.lines.map((l) => ({ ...l, sent: l.quantity })) }
}
