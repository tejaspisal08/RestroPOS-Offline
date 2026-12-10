import { beforeEach, describe, expect, it } from 'vitest'
import type { CartLine, Shop } from '../core/types'
import { backupFileName, exportBackup, readBackup, restoreBackup } from './backup'
import { billsBetween, cancelBill, saveBill } from './bills'
import { db, eraseShop, setMeta, useDatabase } from './db'
import { summarise } from './report'
import { creditPaymentsBetween, settleCredit, udhaarDue, unsettleCredit } from './udhaar'
import { createShop, starterMenu } from './seed'
import { toPrinterText } from '../core/escpos'

const shopInput: Omit<Shop, 'id' | 'createdAt'> = {
  name: 'Sharma Sweets', type: 'sweets', gstMode: 'none', pricesIncludeTax: true, roundOff: true,
  paperWidth: 58, language: 'hi',
}
const ladoo: CartLine = { key: 'a', itemId: 'ladoo', name: 'Motichoor ladoo', sellBy: 'weight', unitPrice: 48000, quantity: 500, gstRateBp: 0 }
const samosa: CartLine = { key: 'b', itemId: 'samosa', name: 'Samosa', sellBy: 'piece', unitPrice: 2000, quantity: 3, gstRateBp: 0 }
let n = 0

// The checksum has no secret: anyone can edit a file and recompute it. Every field is checked.
const resign = async (b: Record<string, unknown>) => {
  const parts = [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters, b.tables ?? [], b.openOrders ?? []]
  const body = JSON.stringify((b.version as number) >= 3 ? [...parts, b.creditPayments ?? []] : parts)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return JSON.stringify({ ...b, checksum: [...new Uint8Array(hash)].map((x) => x.toString(16).padStart(2, '0')).join('') })
}

beforeEach(async () => {
  useDatabase(`test-${++n}`)
  await createShop(shopInput, true)
})

describe('setup', () => {
  it('creates the shop and a starter menu for its type', async () => {
    expect((await db.shop.get('shop'))?.name).toBe('Sharma Sweets')
    // The test shop is set up in Hindi, so its starter menu is in Hindi
    expect((await db.items.toArray()).some((i) => i.name === 'काजू कतली' && i.sellBy === 'weight')).toBe(true)
  })
  it('dhaba menus have half/full portions', () => {
    const dal = starterMenu('dhaba').items.find((i) => i.name === 'Dal tadka')
    expect(dal?.portions?.map((p) => [p.label, p.price])).toEqual([['Half', 9000], ['Full', 16000]])
  })
  it('names the starter menu in the shop language, every item and category', () => {
    const dal = starterMenu('dhaba', 'hi').items.find((i) => i.price === 0 && i.portions?.[0]?.price === 9000)
    expect(dal?.name).toBe('दाल तड़का')
    expect(dal?.portions?.map((p) => p.label)).toEqual(['हाफ़', 'फ़ुल'])
    expect(starterMenu('sweets', 'mr').categories.map((c) => c.name)).toContain('फरसाण')
    const devanagari = /[\u0900-\u097f]/
    for (const type of ['bakery', 'sweets', 'dhaba', 'restaurant', 'cafe'] as const) {
      for (const language of ['hi', 'mr'] as const) {
        const menu = starterMenu(type, language)
        expect([...menu.categories.map((c) => c.name), ...menu.items.map((i) => i.name)].filter((n) => !devanagari.test(n))).toEqual([])
      }
    }
  })
  it('prints a Hindi starter item readably on a thermal printer', () => {
    expect(toPrinterText(starterMenu('dhaba', 'hi').items[0]!.name)).toBe('Daal Tadkaa')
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

  it('refuses edited files whose fields the app would never write, even with a valid checksum', async () => {
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })
    const b = await exportBackup()
    const { checksum: _c, ...rest } = b
    void _c
    await expect(readBackup(await resign({ ...rest }))).resolves.toBeTruthy()
    const injected = { ...rest, shop: { ...rest.shop, paperWidth: '58mm auto}</style><img src=x onerror=alert(1)><style>' } }
    await expect(readBackup(await resign(injected))).rejects.toThrow(/shop\.paperWidth/)
    await expect(readBackup(await resign({ ...rest, shop: { ...rest.shop, upiId: 'not a upi id' } }))).rejects.toThrow(/shop\.upiId/)
    await expect(readBackup(await resign({ ...rest, items: [{ ...rest.items[0], price: -100 }] }))).rejects.toThrow(/items\[0\]\.price/)
    await expect(readBackup(await resign({ ...rest, counters: 'x' }))).rejects.toThrow(/counters/)
    await expect(readBackup(await resign({ ...rest, bills: [rest.bills[0], rest.bills[0]] }))).rejects.toThrow(/duplicate/)
  })
  it('restores its own backups with long text, which the inputs allow', async () => {
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], customer: { name: 'C'.repeat(800) }, note: 'n'.repeat(3000) })
    const { checksum: _c, ...rest } = await exportBackup()
    void _c
    const long = { ...rest, shop: { ...rest.shop, name: 'S'.repeat(600), address: 'a'.repeat(5000), billFooter: 'f'.repeat(5000) }, tables: [{ id: 't1', name: 'T'.repeat(150), sortOrder: 0 }] }
    await expect(readBackup(await resign(long))).resolves.toBeTruthy()
  })
  it('keeps numbering after the restored bills even if the file’s counters are behind', async () => {
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], at: new Date('2027-01-05T10:00:00Z') })
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], at: new Date('2027-01-05T11:00:00Z') })
    const { checksum: _c, ...rest } = await exportBackup()
    void _c
    useDatabase(`test-${++n}-counters`)
    await restoreBackup(await readBackup(await resign({ ...rest, counters: [] })))
    const next = await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }], at: new Date('2027-01-06T10:00:00Z') })
    expect(next.number).toBe('2627/00003')
  })
  it('names files by the day in India, with the day last', async () => {
    const b = await exportBackup()
    expect(backupFileName({ ...b, exportedAt: '2026-11-30T20:00:00.000Z' })).toBe('restropos-backup-sharma-sweets-2026-12-01.json')
    expect(backupFileName({ ...b, exportedAt: '2026-11-30T10:00:00.000Z' }, 'before-restore')).toBe('restropos-backup-sharma-sweets-before-restore-2026-11-30.json')
  })
})

describe('udhaar', () => {
  const credit = (name: string, phone?: string) =>
    saveBill({ cart: [samosa], payments: [{ mode: 'credit', amount: 6000 }], customer: { name, phone } })

  it('lists who owes, settles once, and can be undone', async () => {
    const a = await credit('Ramesh', '98765 43210')
    await credit('ramesh', '+91 9876543210') // the same person, written differently
    await credit('Suresh')
    await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] }) // not udhaar
    let due = await udhaarDue()
    expect(due.map((d) => [d.name, d.due, d.bills.length])).toEqual([['Ramesh', 12000, 2], ['Suresh', 6000, 1]])

    const paid = await settleCredit(a.id, 'upi')
    expect(paid).toMatchObject({ billId: a.id, amount: 6000, mode: 'upi' })
    await expect(settleCredit(a.id, 'cash')).rejects.toThrow(/Already paid/)
    expect((await db.bills.get(a.id))?.payments).toEqual([{ mode: 'credit', amount: 6000 }]) // the bill itself is unchanged
    due = await udhaarDue()
    expect(due[0]).toMatchObject({ name: 'ramesh', due: 6000 }) // only the bill written "ramesh" is still due
    expect(await creditPaymentsBetween(new Date(Date.now() - 60000), new Date(Date.now() + 60000))).toHaveLength(1)

    await unsettleCredit(paid.id)
    expect((await udhaarDue())[0]!.due).toBe(12000)
  })
  it('refuses cancelled bills and bills without udhaar', async () => {
    const c = await credit('Mohan')
    await cancelBill(c.id, 'wrong bill')
    await expect(settleCredit(c.id, 'cash')).rejects.toThrow(/cancelled/)
    expect(await udhaarDue()).toEqual([])
    const cash = await saveBill({ cart: [samosa], payments: [{ mode: 'cash', amount: 6000 }] })
    await expect(settleCredit(cash.id, 'cash')).rejects.toThrow(/no udhaar/)
  })
  it('backs up udhaar paid back, and still reads version 2 files', async () => {
    const c = await credit('Ramesh')
    await settleCredit(c.id, 'cash')
    const text = JSON.stringify(await exportBackup())
    useDatabase(`test-${++n}-restore`)
    await restoreBackup(await readBackup(text))
    expect(await db.creditPayments.toArray()).toHaveLength(1)
    expect(await udhaarDue()).toEqual([])

    const { checksum: _c, creditPayments, ...rest } = JSON.parse(text)
    void _c
    // An older file (version 2, no creditPayments) restores as before
    await expect(readBackup(await resign({ ...rest, version: 2 }))).resolves.toMatchObject({ version: 2 })
    // A payment that doesn't match its bill's udhaar is refused
    const wrong = [{ ...creditPayments[0], amount: 1 }]
    await expect(readBackup(await resign({ ...rest, creditPayments: wrong }))).rejects.toThrow(/creditPayments\[0\]\.amount/)
  })
})
