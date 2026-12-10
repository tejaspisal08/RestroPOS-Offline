import { beforeEach, describe, expect, it } from 'vitest'
import type { CartLine, Shop } from '../core/types'
import { exportBackup, readBackup, restoreBackup } from './backup'
import { saveBill } from './bills'
import { db, useDatabase } from './db'
import { createShop } from './seed'
import { addTables, deleteTable, moveOrder, nextKotNumber, tableOrder } from './tables'

const dhaba: Omit<Shop, 'id' | 'createdAt'> = {
  name: 'Highway Dhaba', type: 'dhaba', gstMode: 'none', pricesIncludeTax: true, roundOff: true,
  paperWidth: 58, language: 'hi', tablesEnabled: true,
}
const roti: Omit<CartLine, 'key'> = { itemId: 'roti', name: 'Tandoori roti', sellBy: 'piece', unitPrice: 1500, quantity: 1, gstRateBp: 0 }
let n = 0
let t1 = ''
let t2 = ''

beforeEach(async () => {
  useDatabase(`tables-${++n}`)
  await createShop(dhaba, true)
  const tables = await db.diningTables.orderBy('sortOrder').toArray()
  t1 = tables[0]!.id
  t2 = tables[1]!.id
})

describe('tables', () => {
  it('a dhaba starts with 10 tables; adding more continues the numbering', async () => {
    expect((await db.diningTables.orderBy('sortOrder').toArray()).map((t) => t.name).slice(0, 3)).toEqual(['Table 1', 'Table 2', 'Table 3'])
    await addTables(2)
    expect((await db.diningTables.toArray()).map((t) => t.name)).toContain('Table 12')
  })

  it('names new tables in the shop language', async () => {
    await addTables(2, (n) => `टेबल ${n}`)
    expect((await db.diningTables.toArray()).map((t) => t.name)).toEqual(expect.arrayContaining(['टेबल 1', 'टेबल 2']))
  })

  it('keeps a running bill per table and frees the table when paid', async () => {
    await tableOrder.add(t1, roti)
    await tableOrder.add(t1, roti)
    const order = await db.openOrders.get(t1)
    expect(order?.lines[0]?.quantity).toBe(2)
    const bill = await saveBill({ cart: order!.lines, payments: [{ mode: 'cash', amount: 3000 }], table: { id: t1, name: 'Table 1' } })
    expect(bill.table).toBe('Table 1')
    expect(bill.lines[0]).not.toHaveProperty('sent')
    expect(await db.openOrders.get(t1)).toBeUndefined()
    // Paying the same table twice is refused and uses no bill number
    await expect(saveBill({ cart: order!.lines, payments: [{ mode: 'cash', amount: 3000 }], table: { id: t1, name: 'Table 1' } })).rejects.toThrow(/already paid/)
    expect(await db.bills.count()).toBe(1)
  })

  it('removing the last item frees the table', async () => {
    await tableOrder.add(t1, roti)
    const key = (await db.openOrders.get(t1))!.lines[0]!.key
    await tableOrder.setQuantity(t1, key, 0)
    expect(await db.openOrders.get(t1)).toBeUndefined()
  })

  it('remembers what the kitchen has', async () => {
    await tableOrder.add(t1, roti)
    await tableOrder.markSent(t1)
    await tableOrder.add(t1, roti)
    const line = (await db.openOrders.get(t1))!.lines[0]!
    expect([line.quantity, line.sent]).toEqual([2, 1])
    expect([await nextKotNumber(), await nextKotNumber()]).toEqual([1, 2])
  })

  it('moves a running bill only to a free table', async () => {
    await tableOrder.add(t1, roti)
    await tableOrder.add(t2, roti)
    await expect(moveOrder(t1, t2)).rejects.toThrow(/already has/)
    const t3 = (await db.diningTables.orderBy('sortOrder').toArray())[2]!.id
    await moveOrder(t1, t3)
    expect(await db.openOrders.get(t1)).toBeUndefined()
    expect((await db.openOrders.get(t3))?.lines).toHaveLength(1)
  })

  it('a busy table cannot be deleted', async () => {
    await tableOrder.add(t1, roti)
    await expect(deleteTable(t1)).rejects.toThrow(/running bill/)
    await deleteTable(t2)
    expect(await db.diningTables.get(t2)).toBeUndefined()
  })
})

describe('backups with tables', () => {
  it('include tables and running bills', async () => {
    await tableOrder.add(t1, roti)
    const text = JSON.stringify(await exportBackup())
    useDatabase(`tables-${++n}-restore`)
    await restoreBackup(await readBackup(text))
    expect(await db.diningTables.count()).toBe(10)
    expect((await db.openOrders.get(t1))?.lines).toHaveLength(1)
  })

  it('backups from before tables (version 1) still restore', async () => {
    const shop = (await db.shop.get('shop'))!
    const v1 = { format: 'restropos-offline-backup', version: 1, exportedAt: '2026-11-29T10:00:00.000Z', shop, categories: [], items: [], bills: [], counters: [] }
    const bytes = new TextEncoder().encode(JSON.stringify([v1.format, v1.version, v1.exportedAt, v1.shop, v1.categories, v1.items, v1.bills, v1.counters]))
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
    useDatabase(`tables-${++n}-v1`)
    await restoreBackup(await readBackup(JSON.stringify({ ...v1, checksum: hash })))
    expect((await db.shop.get('shop'))?.name).toBe('Highway Dhaba')
    expect(await db.diningTables.count()).toBe(0)
  })
})
