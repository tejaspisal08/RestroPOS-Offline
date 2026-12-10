// A backup file can come from anywhere (a pen drive, WhatsApp, someone else's phone),
// so restore checks every field before it reaches the database. Values that end up in
// printed HTML (paperWidth), payment QR codes (upiId) or bill arithmetic must have
// exactly the shape the app itself would have written.
import { isValidUpiId } from '../core/upi'
import { BackupError } from './backupError'

type Obj = Record<string, unknown>

class Bad extends Error {}

const fail = (where: string): never => {
  throw new Bad(where)
}
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown, where: string): Obj => (isObj(v) ? v : fail(where))
const arr = (v: unknown, where: string): unknown[] => (Array.isArray(v) ? v : fail(where))
// Text the owner types (names, address, footer, notes…) has no length limit in the UI, so
// any limit here below what can be typed would refuse the app's own backups. One generous
// cap only stops absurd values; fields the app generates (ids, keys, dates) stay tight.
const TEXT = 100_000
const ID = 100
const str = (v: unknown, where: string, max = TEXT): string => (typeof v === 'string' && v.length <= max ? v : fail(where))
const optStr = (v: unknown, where: string, max = TEXT): void => {
  if (v !== undefined) str(v, where, max)
}
const bool = (v: unknown, where: string): boolean => (typeof v === 'boolean' ? v : fail(where))
const optBool = (v: unknown, where: string): void => {
  if (v !== undefined) bool(v, where)
}
const int = (v: unknown, where: string, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : fail(where)
const optInt = (v: unknown, where: string, min = 0): void => {
  if (v !== undefined) int(v, where, min)
}
const oneOf = <T extends string | number>(v: unknown, options: readonly T[], where: string): T =>
  options.includes(v as T) ? (v as T) : fail(where)
const date = (v: unknown, where: string): string => {
  const s = str(v, where, 40)
  return Number.isNaN(Date.parse(s)) ? fail(where) : s
}

const SHOP_TYPES = ['bakery', 'sweets', 'dhaba', 'restaurant', 'cafe', 'other'] as const
const GST_MODES = ['none', 'composition', 'regular'] as const
const SELL_BY = ['piece', 'weight', 'portion'] as const
const PAY_MODES = ['cash', 'upi', 'card', 'credit'] as const
const MAX_GST_BP = 10000 // 100 %, far above any real slab

function checkShop(v: unknown): void {
  const s = obj(v, 'shop')
  if (s.id !== 'shop') fail('shop.id')
  if (!str(s.name, 'shop.name').trim()) fail('shop.name')
  oneOf(s.type, SHOP_TYPES, 'shop.type')
  optStr(s.phone, 'shop.phone')
  optStr(s.address, 'shop.address')
  optStr(s.gstin, 'shop.gstin') // Settings can keep a half-typed GSTIN while GST is off
  optStr(s.fssai, 'shop.fssai')
  oneOf(s.gstMode, GST_MODES, 'shop.gstMode')
  bool(s.pricesIncludeTax, 'shop.pricesIncludeTax')
  bool(s.roundOff, 'shop.roundOff')
  if (s.upiId !== undefined && !isValidUpiId(str(s.upiId, 'shop.upiId'))) fail('shop.upiId')
  if (s.billPrefix !== undefined && !/^[A-Z0-9]{1,6}$/.test(str(s.billPrefix, 'shop.billPrefix', 6))) fail('shop.billPrefix')
  optStr(s.billFooter, 'shop.billFooter')
  oneOf(s.paperWidth, [58, 80] as const, 'shop.paperWidth')
  oneOf(s.language, ['en', 'hi', 'mr'] as const, 'shop.language')
  optBool(s.tablesEnabled, 'shop.tablesEnabled')
  date(s.createdAt, 'shop.createdAt')
}

function checkCartLine(v: unknown, where: string): Obj {
  const l = obj(v, where)
  str(l.key, `${where}.key`, ID)
  str(l.itemId, `${where}.itemId`, ID)
  str(l.name, `${where}.name`)
  oneOf(l.sellBy, SELL_BY, `${where}.sellBy`)
  optStr(l.portionLabel, `${where}.portionLabel`)
  int(l.unitPrice, `${where}.unitPrice`)
  int(l.quantity, `${where}.quantity`, 1)
  int(l.gstRateBp, `${where}.gstRateBp`, 0, MAX_GST_BP)
  optStr(l.hsn, `${where}.hsn`)
  return l
}

function checkDiscount(v: unknown, where: string): void {
  if (v === null || v === undefined) return
  const d = obj(v, where)
  if (d.kind === 'amount') int(d.value, `${where}.value`)
  else if (d.kind === 'percent') int(d.valueBp, `${where}.valueBp`, 0, 10000)
  else fail(where)
}

function checkItem(v: unknown, where: string): void {
  const i = obj(v, where)
  str(i.id, `${where}.id`, ID)
  str(i.name, `${where}.name`)
  str(i.categoryId, `${where}.categoryId`, ID)
  oneOf(i.sellBy, SELL_BY, `${where}.sellBy`)
  int(i.price, `${where}.price`)
  if (i.portions !== undefined) {
    arr(i.portions, `${where}.portions`).forEach((p, n) => {
      const portion = obj(p, `${where}.portions[${n}]`)
      str(portion.id, `${where}.portions[${n}].id`, ID)
      str(portion.label, `${where}.portions[${n}].label`)
      int(portion.price, `${where}.portions[${n}].price`)
    })
  }
  int(i.gstRateBp, `${where}.gstRateBp`, 0, MAX_GST_BP)
  optStr(i.hsn, `${where}.hsn`)
  bool(i.favourite, `${where}.favourite`)
  bool(i.active, `${where}.active`)
  int(i.sortOrder, `${where}.sortOrder`, Number.MIN_SAFE_INTEGER)
}

function checkBill(v: unknown, where: string): Obj {
  const b = obj(v, where)
  str(b.id, `${where}.id`, ID)
  str(b.number, `${where}.number`, 40)
  if (!/^\d{4}$/.test(str(b.fy, `${where}.fy`, 4))) fail(`${where}.fy`)
  int(b.seq, `${where}.seq`, 1)
  date(b.createdAt, `${where}.createdAt`)
  oneOf(b.gstMode, GST_MODES, `${where}.gstMode`)
  bool(b.pricesIncludeTax, `${where}.pricesIncludeTax`)
  arr(b.lines, `${where}.lines`).forEach((l, n) => {
    const line = checkCartLine(l, `${where}.lines[${n}]`)
    for (const k of ['gross', 'discount', 'taxable', 'cgst', 'sgst', 'total']) int(line[k], `${where}.lines[${n}].${k}`)
  })
  const t = obj(b.totals, `${where}.totals`)
  for (const k of ['gross', 'discount', 'taxable', 'cgst', 'sgst', 'total']) int(t[k], `${where}.totals.${k}`)
  int(t.roundOff, `${where}.totals.roundOff`, -100) // round-off can go either way by up to 50 paise
  arr(b.payments, `${where}.payments`).forEach((p, n) => {
    const pay = obj(p, `${where}.payments[${n}]`)
    oneOf(pay.mode, PAY_MODES, `${where}.payments[${n}].mode`)
    int(pay.amount, `${where}.payments[${n}].amount`)
  })
  optInt(b.cashTendered, `${where}.cashTendered`)
  if (b.customer !== undefined) {
    const c = obj(b.customer, `${where}.customer`)
    optStr(c.name, `${where}.customer.name`)
    optStr(c.phone, `${where}.customer.phone`)
  }
  optStr(b.note, `${where}.note`)
  optStr(b.table, `${where}.table`)
  oneOf(b.status, ['paid', 'cancelled'] as const, `${where}.status`)
  if (b.cancelled !== undefined) {
    const c = obj(b.cancelled, `${where}.cancelled`)
    date(c.at, `${where}.cancelled.at`)
    str(c.reason, `${where}.cancelled.reason`)
  }
  return b
}

/**
 * Throws with the first field that isn't what the app would have written.
 * Version 2+ files carry tables and running table bills; version 3+ udhaar paid back.
 */
export function checkBackupData(b: Obj, version: number): void {
  const withTables = version >= 2
  try {
    checkShop(b.shop)
    arr(b.categories, 'categories').forEach((c, n) => {
      const cat = obj(c, `categories[${n}]`)
      str(cat.id, `categories[${n}].id`, ID)
      str(cat.name, `categories[${n}].name`)
      int(cat.sortOrder, `categories[${n}].sortOrder`, Number.MIN_SAFE_INTEGER)
    })
    arr(b.items, 'items').forEach((i, n) => checkItem(i, `items[${n}]`))
    const numbers = new Set<unknown>()
    arr(b.bills, 'bills').forEach((x, n) => {
      const bill = checkBill(x, `bills[${n}]`)
      if (numbers.has(bill.number)) fail(`bills[${n}].number (duplicate)`)
      numbers.add(bill.number)
    })
    arr(b.counters, 'counters').forEach((c, n) => {
      const counter = obj(c, `counters[${n}]`)
      str(counter.key, `counters[${n}].key`, ID)
      int(counter.value, `counters[${n}].value`)
    })
    if (withTables) {
      arr(b.tables ?? [], 'tables').forEach((x, n) => {
        const t = obj(x, `tables[${n}]`)
        str(t.id, `tables[${n}].id`, ID)
        str(t.name, `tables[${n}].name`)
        int(t.sortOrder, `tables[${n}].sortOrder`, Number.MIN_SAFE_INTEGER)
      })
      arr(b.openOrders ?? [], 'openOrders').forEach((x, n) => {
        const o = obj(x, `openOrders[${n}]`)
        str(o.tableId, `openOrders[${n}].tableId`, ID)
        arr(o.lines, `openOrders[${n}].lines`).forEach((l, k) => {
          const line = checkCartLine(l, `openOrders[${n}].lines[${k}]`)
          optInt(line.sent, `openOrders[${n}].lines[${k}].sent`)
        })
        checkDiscount(o.discount, `openOrders[${n}].discount`)
        date(o.openedAt, `openOrders[${n}].openedAt`)
        date(o.updatedAt, `openOrders[${n}].updatedAt`)
      })
    }
    if (version >= 3) {
      // Udhaar paid back: only for a bill in this file that has udhaar, once per bill
      const credit = new Map<unknown, number>()
      arr(b.bills, 'bills').forEach((x) => {
        const bill = x as Obj
        const due = (bill.payments as Obj[]).filter((p) => p.mode === 'credit').reduce((sum, p) => sum + (p.amount as number), 0)
        credit.set(bill.id, due)
      })
      const seen = new Set<unknown>()
      arr(b.creditPayments ?? [], 'creditPayments').forEach((x, n) => {
        const p = obj(x, `creditPayments[${n}]`)
        str(p.id, `creditPayments[${n}].id`, ID)
        str(p.billId, `creditPayments[${n}].billId`, ID)
        if (!credit.get(p.billId)) fail(`creditPayments[${n}].billId`)
        if (seen.has(p.billId)) fail(`creditPayments[${n}].billId (duplicate)`)
        seen.add(p.billId)
        if (int(p.amount, `creditPayments[${n}].amount`, 1) !== credit.get(p.billId)) fail(`creditPayments[${n}].amount`)
        oneOf(p.mode, ['cash', 'upi', 'card'] as const, `creditPayments[${n}].mode`)
        date(p.at, `creditPayments[${n}].at`)
      })
    }
  } catch (err) {
    if (err instanceof Bad) throw new BackupError('badData', `The backup file has data this app would never write (${err.message}). It was not restored.`, { field: err.message })
    throw err
  }
}
