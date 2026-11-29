// Backup = one JSON file with everything. Owners keep it on a pen drive, Google Drive
// or WhatsApp-to-self; restoring it on a new phone or PC brings the shop back.
import type { Bill, Category, DiningTable, Item, OpenOrder, Shop } from '../core/types'
import { db, setMeta, type Counter } from './db'

const FORMAT = 'restropos-offline-backup'
// 1: shop, categories, items, bills, counters
// 2: + tables and running table bills
const VERSION = 2

export interface Backup {
  format: typeof FORMAT
  version: number
  exportedAt: string
  shop: Shop
  categories: Category[]
  items: Item[]
  bills: Bill[]
  counters: Counter[]
  tables?: DiningTable[] // version 2+
  openOrders?: OpenOrder[] // version 2+
  checksum: string
}

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// The checksummed content. Never change an existing version's list: old backups must still verify.
const body = (b: Omit<Backup, 'checksum'>) =>
  JSON.stringify(
    b.version >= 2
      ? [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters, b.tables ?? [], b.openOrders ?? []]
      : [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters],
  )

/** markAsOffDevice: the owner is taking this copy off the device, so the reminder resets.
 *  Automatic on-device copies pass false. */
export async function exportBackup({ markAsOffDevice = true } = {}): Promise<Backup> {
  const shop = await db.shop.get('shop')
  if (!shop) throw new Error('Nothing to back up yet')
  const data = {
    format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), shop,
    categories: await db.categories.toArray(), items: await db.items.toArray(),
    bills: await db.bills.toArray(), counters: await db.counters.toArray(),
    tables: await db.diningTables.toArray(), openOrders: await db.openOrders.toArray(),
  } as const
  const backup: Backup = { ...data, checksum: await sha256(body(data)) }
  if (markAsOffDevice) await setMeta('lastBackupAt', backup.exportedAt)
  return backup
}

export function backupFileName(b: Backup): string {
  const day = b.exportedAt.slice(0, 10)
  const name = b.shop.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'shop'
  return `restropos-backup-${name}-${day}.json`
}

/** Checks a backup file without changing anything. Throws with a reason the owner can read. */
export async function readBackup(text: string): Promise<Backup> {
  let b: Backup
  try {
    b = JSON.parse(text)
  } catch {
    throw new Error('This is not a RestroPOS backup file')
  }
  if (b?.format !== FORMAT) throw new Error('This is not a RestroPOS backup file')
  if (b.version > VERSION) throw new Error('This backup is from a newer version of the app. Update the app first.')
  if (!b.shop || !Array.isArray(b.items) || !Array.isArray(b.bills)) throw new Error('The backup file is incomplete')
  const { checksum, ...rest } = b
  if ((await sha256(body(rest))) !== checksum) throw new Error('The backup file is damaged or was edited')
  return b
}

/** Replaces everything on this device with the backup. */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction('rw', [db.shop, db.categories, db.items, db.bills, db.counters, db.diningTables, db.openOrders], async () => {
    await Promise.all([db.shop.clear(), db.categories.clear(), db.items.clear(), db.bills.clear(), db.counters.clear(), db.diningTables.clear(), db.openOrders.clear()])
    await db.shop.put(b.shop)
    await db.categories.bulkPut(b.categories)
    await db.items.bulkPut(b.items)
    await db.bills.bulkPut(b.bills)
    await db.counters.bulkPut(b.counters)
    await db.diningTables.bulkPut(b.tables ?? [])
    await db.openOrders.bulkPut(b.openOrders ?? [])
  })
}
