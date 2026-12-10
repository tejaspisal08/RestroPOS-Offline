// Udhaar (credit): bills paid "later". Settling one records the payment beside the bill;
// the bill itself is never edited after saving (see CLAUDE.md).
import type { Paise } from '../core/money'
import type { Bill, CreditPayment } from '../core/types'
import { db, newId } from './db'

/** The udhaar part of a bill (0 when it has none) */
export const creditDue = (bill: Bill): Paise => bill.payments.filter((p) => p.mode === 'credit').reduce((sum, p) => sum + p.amount, 0)

/** Records that a bill's udhaar has been paid back in full. One per bill. */
export async function settleCredit(billId: string, mode: CreditPayment['mode'], at = new Date()): Promise<CreditPayment> {
  return db.transaction('rw', db.bills, db.creditPayments, async () => {
    const bill = await db.bills.get(billId)
    if (!bill) throw new Error('Bill not found')
    if (bill.status === 'cancelled') throw new Error('This bill is cancelled')
    const amount = creditDue(bill)
    if (amount <= 0) throw new Error('This bill has no udhaar')
    if (await db.creditPayments.where('billId').equals(billId).count()) throw new Error('Already paid')
    const payment: CreditPayment = { id: newId(), billId, amount, mode, at: at.toISOString() }
    await db.creditPayments.add(payment)
    return payment
  })
}

/** Undo a settlement recorded by mistake: the udhaar is due again */
export async function unsettleCredit(paymentId: string): Promise<void> {
  await db.creditPayments.delete(paymentId)
}

export const paymentFor = (billId: string): Promise<CreditPayment | undefined> => db.creditPayments.where('billId').equals(billId).first()

/** Who still owes: unpaid udhaar on bills that stand, grouped by customer, biggest first */
export interface Debtor {
  key: string
  name?: string
  phone?: string
  due: Paise
  bills: Bill[]
}
export async function udhaarDue(): Promise<Debtor[]> {
  const settled = new Set((await db.creditPayments.toArray()).map((p) => p.billId))
  const bills = (await db.bills.where('status').equals('paid').filter((b) => creditDue(b) > 0 && !settled.has(b.id)).toArray())
    // Oldest first (bill number breaks ties): a customer keeps their first-written name
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number.localeCompare(b.number))
  const byCustomer = new Map<string, Debtor>()
  for (const b of bills) {
    // The same person, whether the bill has their phone, their name or both
    const key = b.customer?.phone?.replace(/\D/g, '').slice(-10) || b.customer?.name?.trim().toLowerCase() || '?'
    const d = byCustomer.get(key) ?? { key, name: b.customer?.name, phone: b.customer?.phone, due: 0, bills: [] }
    d.name ??= b.customer?.name
    d.phone ??= b.customer?.phone
    d.due += creditDue(b)
    d.bills.push(b)
    byCustomer.set(key, d)
  }
  // Biggest first; the same amount in name order, so the list never reorders by itself
  return [...byCustomer.values()].sort((a, b) => b.due - a.due || a.key.localeCompare(b.key))
}

/** Udhaar paid back between two times, by how it was paid (for the report) */
export async function creditPaymentsBetween(from: Date, to: Date): Promise<CreditPayment[]> {
  return db.creditPayments.where('at').between(from.toISOString(), to.toISOString(), true, false).toArray()
}
