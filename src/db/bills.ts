import { billNumber, computeBill, financialYear, type Discount } from '../core/billing'
import type { Paise } from '../core/money'
import type { Bill, CartLine, Payment } from '../core/types'
import { db, newId } from './db'

export interface SaveBillInput {
  cart: CartLine[]
  discount?: Discount
  payments: Payment[]
  cashTendered?: Paise
  customer?: Bill['customer']
  note?: string
  /** Paying a table's running bill: the table is freed in the same transaction */
  table?: { id: string; name: string }
  at?: Date
}

/**
 * Saves a paid bill and gives it the next number for its financial year, in one
 * transaction: two bills can never get the same number, and a failed save uses none.
 */
export async function saveBill(input: SaveBillInput): Promise<Bill> {
  if (input.cart.length === 0) throw new Error('The bill is empty')
  const shop = await db.shop.get('shop')
  if (!shop) throw new Error('Set up the shop first')

  // Kitchen bookkeeping ("sent") doesn't belong on the bill
  const cart: CartLine[] = input.cart.map((l) => {
    const { sent: _sent, ...line } = l as CartLine & { sent?: number }
    void _sent
    return line
  })
  const { lines, totals } = computeBill(cart, shop, input.discount ?? null)
  const paid = input.payments.reduce((a, p) => a + p.amount, 0)
  if (input.payments.some((p) => p.amount < 0)) throw new Error('Payment amounts cannot be negative')
  if (paid !== totals.total) throw new Error(`Payments (${paid}) must equal the bill total (${totals.total})`)
  if (input.payments.some((p) => p.mode === 'credit') && !input.customer?.name && !input.customer?.phone) {
    throw new Error('A credit (pay later) bill needs the customer’s name or phone')
  }

  const at = input.at ?? new Date()
  const fy = financialYear(at)
  return db.transaction('rw', db.bills, db.counters, db.openOrders, async () => {
    if (input.table && !(await db.openOrders.get(input.table.id))) throw new Error('This table was already paid or moved')
    const key = `bill:${fy}`
    const seq = ((await db.counters.get(key))?.value ?? 0) + 1
    await db.counters.put({ key, value: seq })
    const bill: Bill = {
      id: newId(),
      number: billNumber(fy, seq, shop.billPrefix),
      fy,
      seq,
      createdAt: at.toISOString(),
      gstMode: shop.gstMode,
      pricesIncludeTax: shop.pricesIncludeTax,
      lines,
      totals,
      payments: input.payments.filter((p) => p.amount > 0),
      cashTendered: input.cashTendered,
      customer: input.customer,
      note: input.note,
      table: input.table?.name,
      status: 'paid',
    }
    await db.bills.add(bill)
    if (input.table) await db.openOrders.delete(input.table.id)
    return bill
  })
}

/** Bills are never deleted: a cancelled bill keeps its number and shows as cancelled. */
export async function cancelBill(id: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error('Give a reason for cancelling')
  await db.transaction('rw', db.bills, async () => {
    const bill = await db.bills.get(id)
    if (!bill) throw new Error('Bill not found')
    if (bill.status === 'cancelled') throw new Error('Already cancelled')
    await db.bills.update(id, { status: 'cancelled', cancelled: { at: new Date().toISOString(), reason: reason.trim() } })
  })
}

/** Bills from local midnight `from` up to (not including) `to` */
export async function billsBetween(from: Date, to: Date): Promise<Bill[]> {
  return db.bills.where('createdAt').between(from.toISOString(), to.toISOString(), true, false).reverse().toArray()
}
