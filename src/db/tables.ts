// Tables and their running bills (dhabas, restaurants).
import type { Discount } from '../core/billing'
import { addLine, emptyTicket, markAllSent, putBack, removeLine, setQuantity, type RemovedLine, type Ticket } from '../core/order'
import type { CartLine, DiningTable, OpenOrder } from '../core/types'
import { db, newId } from './db'

/** How a new table is named, in the shop's language (the screens pass t('tables.defaultName')) */
export type TableLabel = (n: number) => string
const englishLabel: TableLabel = (n) => `Table ${n}`

export function defaultTables(count: number, start = 1, label: TableLabel = englishLabel): DiningTable[] {
  return Array.from({ length: count }, (_, i) => ({ id: newId(), name: label(start + i), sortOrder: start + i - 1 }))
}

export async function addTables(count: number, label: TableLabel = englishLabel): Promise<void> {
  const existing = await db.diningTables.toArray()
  const used = new Set(existing.map((t) => t.name))
  let n = 1
  const fresh: DiningTable[] = []
  while (fresh.length < count) {
    const name = label(n++)
    if (!used.has(name)) fresh.push({ id: newId(), name, sortOrder: existing.length + fresh.length })
  }
  await db.diningTables.bulkAdd(fresh)
}

export async function renameTable(id: string, name: string): Promise<void> {
  if (!name.trim()) throw new Error('Table name is empty')
  await db.diningTables.update(id, { name: name.trim() })
}

export async function deleteTable(id: string): Promise<void> {
  await db.transaction('rw', db.diningTables, db.openOrders, async () => {
    if (await db.openOrders.get(id)) throw new Error('This table has a running bill. Settle or move it first.')
    await db.diningTables.delete(id)
  })
}

/** Applies a change to a table's running bill; an emptied bill frees the table. */
async function change(tableId: string, fn: (t: Ticket) => Ticket): Promise<void> {
  await db.transaction('rw', db.openOrders, async () => {
    const current = await db.openOrders.get(tableId)
    const next = fn(current ? { lines: current.lines, discount: current.discount } : emptyTicket())
    const now = new Date().toISOString()
    if (next.lines.length === 0) await db.openOrders.delete(tableId)
    else await db.openOrders.put({ tableId, lines: next.lines, discount: next.discount, openedAt: current?.openedAt ?? now, updatedAt: now })
  })
}

export const tableOrder = {
  add: (tableId: string, line: Omit<CartLine, 'key'>) => change(tableId, (t) => addLine(t, line, newId())),
  setQuantity: (tableId: string, key: string, q: number) => change(tableId, (t) => setQuantity(t, key, q)),
  remove: (tableId: string, key: string) => change(tableId, (t) => removeLine(t, key)),
  setDiscount: (tableId: string, discount: Discount) => change(tableId, (t) => ({ ...t, discount })),
  clear: (tableId: string) => change(tableId, () => emptyTicket()),
  markSent: (tableId: string) => change(tableId, markAllSent),
  putBack: (tableId: string, removed: RemovedLine[], discount?: Discount) => change(tableId, (t) => putBack(t, removed, discount)),
}

/** Next kitchen ticket number (restarts every day) */
export async function nextKotNumber(at = new Date()): Promise<number> {
  const key = `kot:${at.toISOString().slice(0, 10)}`
  return db.transaction('rw', db.counters, async () => {
    const n = ((await db.counters.get(key))?.value ?? 0) + 1
    await db.counters.put({ key, value: n })
    return n
  })
}

/** Moves a running bill to a free table (guests changed tables). */
export async function moveOrder(fromId: string, toId: string): Promise<void> {
  await db.transaction('rw', db.openOrders, async () => {
    const order = await db.openOrders.get(fromId)
    if (!order) throw new Error('Nothing to move')
    if (await db.openOrders.get(toId)) throw new Error('That table already has a running bill')
    await db.openOrders.delete(fromId)
    await db.openOrders.put({ ...order, tableId: toId } satisfies OpenOrder)
  })
}
