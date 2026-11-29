import { beforeEach, describe, expect, it } from 'vitest'
import type { CartLine, Shop } from '../core/types'
import { exportBackup, readBackup, restoreBackup } from './backup'
import { billsBetween, cancelBill, saveBill } from './bills'
import { db, eraseShop, setMeta, useDatabase } from './db'
import { summarise } from './report'
import { createShop, starterMenu } from './seed'

const shopInput: Omit<Shop, 'id' | 'createdAt'> = {
  name: 'Sharma Sweets', type: 'sweets', gstMode: 'none', pricesIncludeTax: true, roundOff: true,
  paperWidth: 58, language: 'hi',
}
const ladoo: CartLine = { key: 'a', itemId: 'ladoo', name: 'Motichoor ladoo', sellBy: 'weight', unitPrice: 48000, quantity: 500, gstRateBp: 0 }
const samosa: CartLine = { key: 'b', itemId: 'samosa', name: 'Samosa', sellBy: 'piece', unitPrice: 2000, quantity: 3, gstRateBp: 0 }
let n = 0

beforeEach(async () => {
  useDatabase(`test-${++n}`)
  await createShop(shopInput, true)
})

describe('setup', () => {
  it('creates the shop and a starter menu for its type', async () => {
    expect((await db.shop.get('shop'))?.name).toBe('Sharma Sweets')
    expect((await db.items.toArray()).some((i) => i.name === 'Kaju katli' && i.sellBy === 'weight')).toBe(true)
  })
  it('dhaba menus have half/full portions', () => {
    const dal = starterMenu('dhaba').items.find((i) => i.name === 'Dal tadka')
    expect(dal?.portions?.map((p) => [p.label, p.price])).toEqual([['Half', 9000], ['Full', 16000]])
  })
})

describe('saving bills', () => {
  it('numbers bills in order within the financial year and restarts on 1 April', async () => {
    const pay = (total: number) => [{ mode: 'cash' as const, amount: total }]
    const b1 = await saveBill({ cart: [samosa], payments: pay(6000), at: new Date('2027-03-31T10:00:00Z') })
    const b2 = await saveBill({ cart: [samosa], payments: pay(6000), at: new Date('2027-03-31T12:00:00Z') })
    const b3 = await saveBill({ cart: [samosa], payments: pay(6000), at: new Date('2027-04-01T05:00:00Z') })
    expect([b1.number, b2.number, b3.number]).toEqual(['2627/00001', '2627/00002', '2728/00001'])
  })
  it('stores computed totals and the payment split', async () => {
    const bill = await saveBill({ cart: [ladoo, samosa], payments: [{ mode: 'cash', amount: 20000 }, { mode: 'upi', amount: 10000 }], cashTendered: 50000 })
    expect(bill.totals.total).toBe(30000) // ₹240 + ₹60
    expect(bill.payments).toHaveLength(2)
    expect(bill.cashTendered).toBe(50000)
  })
  it('refuses payments that don’t add up, empty bills, and anonymous credit', async () => {
    await expect(saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 5000 }] })).rejects.toThrow(/must equal/)
    await expect(saveBill({ cart: [], payments: [] })).rejects.toThrow(/empty/)
    await expect(saveBill({ cart: [samosa], payments: [{ mode: 'credit', amount: 6000 }] })).rejects.toThrow(/customer/)
    expect(await db.bills.count()).toBe(0)
    // A failed save uses no number
    expect((await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })).seq).toBe(1)
  })
  it('allows credit for a named customer', async () => {
    const b = await saveBill({ cart: [samosa], payments: [{ mode: 'credit', amount: 6000 }], customer: { name: 'Ramesh' } })
    expect(b.payments[0]!.mode).toBe('credit')
  })
  it('cancels without deleting, and the report leaves it out', async () => {
    const b = await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })
    await saveBill({ cart: [ladoo], payments: [{ mode: 'upi', amount: 24000 }] })
    await expect(cancelBill(b.id, '')).rejects.toThrow(/reason/)
    await cancelBill(b.id, 'Customer changed mind')
    expect((await db.bills.get(b.id))?.status).toBe('cancelled')
    const r = summarise(await billsBetween(new Date(0), new Date(Date.now() + 1000)))
    expect([r.bills, r.cancelled, r.total, r.byMode.upi, r.byMode.cash]).toEqual([1, 1, 24000, 24000, 0])
    expect(r.items[0]).toMatchObject({ name: 'Motichoor ladoo', quantity: 500, amount: 24000 })
  })
})

describe('start a new shop', () => {
  it('erases the shop, its bills and numbering', async () => {
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })
    await setMeta('lastBackupAt', new Date().toISOString())
    await eraseShop()
    expect(await db.shop.get('shop')).toBeUndefined()
    expect([await db.items.count(), await db.bills.count(), await db.counters.count(), await db.meta.count()]).toEqual([0, 0, 0, 0])
    await createShop({ ...shopInput, name: 'New Dhaba', type: 'dhaba' }, true)
    expect((await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })).seq).toBe(1)
  })
})

describe('backup', () => {
  it('round-trips everything and keeps numbering going', async () => {
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], at: new Date('2027-01-05T10:00:00Z') })
    const text = JSON.stringify(await exportBackup())

    useDatabase(`test-${++n}-restore`)
    await restoreBackup(await readBackup(text))
    expect((await db.shop.get('shop'))?.name).toBe('Sharma Sweets')
    expect(await db.bills.count()).toBe(1)
    const next = await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], at: new Date('2027-01-06T10:00:00Z') })
    expect(next.number).toBe('2627/00002')
  })
  it('rejects edited, foreign and broken files', async () => {
    const backup = await exportBackup()
    const edited = { ...backup, bills: [{ ...backup.bills[0], totals: {} }] }
    await expect(readBackup(JSON.stringify(edited))).rejects.toThrow(/damaged/)
    await expect(readBackup('{"hello":1}')).rejects.toThrow(/not a RestroPOS backup/)
    await expect(readBackup('not json')).rejects.toThrow(/not a RestroPOS backup/)
    await expect(readBackup(JSON.stringify({ ...backup, version: 99 }))).rejects.toThrow(/newer version/)
  })
})
