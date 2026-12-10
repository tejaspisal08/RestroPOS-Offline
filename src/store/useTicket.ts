// One interface over the two kinds of bill being made: the counter bill (memory +
// localStorage) and a table's running bill (database).
import { useLiveQuery } from 'dexie-react-hooks'
import type { Discount } from '../core/billing'
import type { RemovedLine } from '../core/order'
import type { CartLine, DiningTable, OrderLine } from '../core/types'
import { db } from '../db/db'
import { tableOrder } from '../db/tables'
import { useCart } from './cart'

export interface TicketApi {
  lines: OrderLine[]
  discount: Discount
  openedAt?: string
  add: (line: Omit<CartLine, 'key'>) => void
  setQuantity: (key: string, quantity: number) => void
  remove: (key: string) => void
  setDiscount: (d: Discount) => void
  clear: () => void
  /** Undo: puts removed lines (and the discount) back */
  putBack: (removed: RemovedLine[], discount?: Discount) => void
}

const report = (p: Promise<unknown>) => void p.catch((err) => console.error(err))

export function useTicket(table?: DiningTable): TicketApi {
  const cart = useCart()
  const order = useLiveQuery(() => (table ? db.openOrders.get(table.id) : undefined), [table?.id])
  if (!table) return cart
  const id = table.id
  return {
    lines: order?.lines ?? [],
    discount: order?.discount ?? null,
    openedAt: order?.openedAt,
    add: (line) => report(tableOrder.add(id, line)),
    setQuantity: (key, q) => report(tableOrder.setQuantity(id, key, q)),
    remove: (key) => report(tableOrder.remove(id, key)),
    setDiscount: (d) => report(tableOrder.setDiscount(id, d)),
    clear: () => report(tableOrder.clear(id)),
    putBack: (removed, discount) => report(tableOrder.putBack(id, removed, discount)),
  }
}
