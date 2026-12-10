// The shop's data, stored on the device (IndexedDB via Dexie). Nothing leaves the device
// unless the owner exports a backup.
import Dexie, { type Table } from 'dexie'
import type { Bill, Category, CreditPayment, DiningTable, Item, OpenOrder, Shop } from '../core/types'

export interface Counter {
  key: string // "bill:2627"
  value: number
}

export interface Meta {
  key: string // "lastBackupAt", ...
  value: string
}

export class ShopDB extends Dexie {
  shop!: Table<Shop, string>
  categories!: Table<Category, string>
  items!: Table<Item, string>
  bills!: Table<Bill, string>
  counters!: Table<Counter, string>
  meta!: Table<Meta, string>
  diningTables!: Table<DiningTable, string>
  openOrders!: Table<OpenOrder, string>
  creditPayments!: Table<CreditPayment, string>

  constructor(name = 'restropos-offline') {
    super(name)
    this.version(1).stores({
      shop: 'id',
      categories: 'id, sortOrder',
      items: 'id, categoryId, favourite, active, sortOrder',
      bills: 'id, &number, createdAt, fy, status',
      counters: 'key',
      meta: 'key',
    })
    // v2: tables and their running bills (dhabas, restaurants). Existing data is untouched.
    this.version(2).stores({
      diningTables: 'id, sortOrder',
      openOrders: 'tableId',
    })
    // v3: udhaar paid back, one per bill (bills themselves are never edited). Existing data is untouched.
    this.version(3).stores({
      creditPayments: 'id, &billId, at',
    })
  }
}

export let db = new ShopDB()

/** Tests use a fresh database each time */
export function useDatabase(name: string): ShopDB {
  db = new ShopDB(name)
  return db
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export async function getMeta(key: string): Promise<string | undefined> {
  return (await db.meta.get(key))?.value
}

export async function setMeta(key: string, value: string): Promise<void> {
  await db.meta.put({ key, value })
}

/**
 * Removes the shop and everything in it from this device (bills, items, numbering),
 * so the app shows first-time setup again. Printer settings stay: they belong to the
 * device. The caller must have confirmed with the owner and offered a backup.
 */
export async function eraseShop(): Promise<void> {
  await db.transaction('rw', [db.shop, db.categories, db.items, db.bills, db.counters, db.meta, db.diningTables, db.openOrders, db.creditPayments], async () => {
    await Promise.all([db.shop.clear(), db.categories.clear(), db.items.clear(), db.bills.clear(), db.counters.clear(), db.meta.clear(), db.diningTables.clear(), db.openOrders.clear(), db.creditPayments.clear()])
  })
}
