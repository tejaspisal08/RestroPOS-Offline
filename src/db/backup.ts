// Backup = one JSON file with everything. Owners keep it on a pen drive, Google Drive
// or WhatsApp-to-self; restoring it on a new phone or PC brings the shop back.
import { istDay } from '../core/format'
import type { Bill, Category, CreditPayment, DiningTable, Item, OpenOrder, Shop } from '../core/types'
import { checkBackupData } from './backupCheck'
import { BackupError } from './backupError'
import { db, setMeta, type Counter } from './db'

const FORMAT = 'restropos-offline-backup'
// 1: shop, categories, items, bills, counters
// 2: + tables and running table bills
// 3: + udhaar paid back (creditPayments)
const VERSION = 3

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
  creditPayments?: CreditPayment[] // version 3+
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
    b.version >= 3
      ? [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters, b.tables ?? [], b.openOrders ?? [], b.creditPayments ?? []]
      : b.version >= 2
        ? [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters, b.tables ?? [], b.openOrders ?? []]
        : [b.format, b.version, b.exportedAt, b.shop, b.categories, b.items, b.bills, b.counters],
  )

/** markAsOffDevice: the owner is taking this copy off the device, so the reminder resets.
 *  Automatic on-device copies pass false. */
export async function exportBackup({ markAsOffDevice = true } = {}): Promise<Backup> {
  const shop = await db.shop.get('shop')
  if (!shop) throw new BackupError('nothingYet', 'Nothing to back up yet')
  const data = {
    format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), shop,
    categories: await db.categories.toArray(), items: await db.items.toArray(),
    bills: await db.bills.toArray(), counters: await db.counters.toArray(),
    tables: await db.diningTables.toArray(), openOrders: await db.openOrders.toArray(),
    creditPayments: await db.creditPayments.toArray(),
  } as const
  const backup: Backup = { ...data, checksum: await sha256(body(data)) }
  if (markAsOffDevice) await setMeta('lastBackupAt', backup.exportedAt)
  return backup
}

/** restropos-backup-<shop>[-<tag>]-<IST day>.json. The day comes last, so every copy has its date in one place. */
export function backupFileName(b: Backup, tag?: string): string {
  const name = b.shop.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'shop'
  return `restropos-backup-${name}${tag ? `-${tag}` : ''}-${istDay(new Date(b.exportedAt))}.json`
}

/**
 * Checks a backup file without changing anything. Throws with a reason the owner can read.
 * The checksum only catches accidental damage: anyone can recompute it, so every field is
 * also checked, and the restore screen shows the owner what will change (UPI ID, GSTIN).
 */
export async function readBackup(text: string): Promise<Backup> {
  let b: Backup
  try {
    b = JSON.parse(text)
  } catch {
    throw new BackupError('notBackup', 'This is not a RestroPOS backup file')
  }
  if (b?.format !== FORMAT) throw new BackupError('notBackup', 'This is not a RestroPOS backup file')
  if (!Number.isInteger(b.version) || b.version < 1) throw new BackupError('notBackup', 'This is not a RestroPOS backup file')
  if (b.version > VERSION) throw new BackupError('newer', 'This backup is from a newer version of the app. Update the app first.')
  if (!b.shop || !Array.isArray(b.items) || !Array.isArray(b.bills)) throw new BackupError('incomplete', 'The backup file is incomplete')
  const { checksum, ...rest } = b
  if ((await sha256(body(rest))) !== checksum) throw new BackupError('damaged', 'The backup file is damaged (it does not match its checksum)')
  if (typeof b.exportedAt !== 'string' || Number.isNaN(Date.parse(b.exportedAt))) throw new BackupError('incomplete', 'The backup file is incomplete')
  checkBackupData(b as unknown as Record<string, unknown>, b.version)
  // Older files lack the later tables, and their checksum doesn't cover any: ignore extras
  if (b.version < 2) return { ...b, tables: undefined, openOrders: undefined, creditPayments: undefined }
  if (b.version < 3) return { ...b, creditPayments: undefined }
  return b
}

/** Highest bill number per financial year, so numbering never reuses a restored number. */
function countersFor(b: Backup): Counter[] {
  const counters = new Map(b.counters.map((c) => [c.key, c.value]))
  for (const bill of b.bills) {
    const key = `bill:${bill.fy}`
    counters.set(key, Math.max(counters.get(key) ?? 0, bill.seq))
  }
  return [...counters].map(([key, value]) => ({ key, value }))
}

/** Replaces everything on this device with the backup. */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction('rw', [db.shop, db.categories, db.items, db.bills, db.counters, db.diningTables, db.openOrders, db.creditPayments], async () => {
    await Promise.all([db.shop.clear(), db.categories.clear(), db.items.clear(), db.bills.clear(), db.counters.clear(), db.diningTables.clear(), db.openOrders.clear(), db.creditPayments.clear()])
    await db.shop.put(b.shop)
    await db.categories.bulkPut(b.categories)
    await db.items.bulkPut(b.items)
    await db.bills.bulkPut(b.bills)
    await db.counters.bulkPut(countersFor(b))
    await db.diningTables.bulkPut(b.tables ?? [])
    await db.openOrders.bulkPut(b.openOrders ?? [])
    await db.creditPayments.bulkPut(b.creditPayments ?? [])
  })
}
