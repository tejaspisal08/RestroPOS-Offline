// Bill arithmetic: line amounts, discount, GST, round-off, bill numbers.
// Pure functions, fully tested (billing.test.ts). The UI and the database only call these.
import { divRoundHalfEven, divRoundHalfUp, type Paise } from './money'
import type { BillLine, BillTotals, CartLine, GstMode } from './types'

export interface TaxSettings {
  gstMode: GstMode
  pricesIncludeTax: boolean
  roundOff: boolean
}

/** Amount for one cart line before discount. Weight lines: price per kg × grams. */
export function lineGross(line: Pick<CartLine, 'sellBy' | 'unitPrice' | 'quantity'>): Paise {
  if (line.quantity <= 0 || !Number.isInteger(line.quantity)) throw new Error('Quantity must be a whole number above zero')
  if (line.sellBy === 'weight') return divRoundHalfEven(line.unitPrice * line.quantity, 1000)
  return line.unitPrice * line.quantity
}

/**
 * "₹200 worth" of a weighed item: the most grams whose price is not above the amount
 * (rounded down: never charge more than the customer asked for). 0 if none fits.
 */
export function gramsForAmount(amount: Paise, pricePerKg: Paise): number {
  if (amount <= 0 || pricePerKg <= 0) return 0
  return Math.floor((amount * 1000) / pricePerKg)
}

/** Split a discount across amounts in proportion (largest remainder), never more than an amount. */
export function allocate(total: Paise, amounts: Paise[]): Paise[] {
  const sum = amounts.reduce((a, b) => a + b, 0)
  if (total <= 0 || sum === 0) return amounts.map(() => 0)
  const capped = Math.min(total, sum)
  const exact = amounts.map((a) => (a * capped) / sum)
  const shares = exact.map(Math.floor)
  let left = capped - shares.reduce((a, b) => a + b, 0)
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (const { i } of order) {
    if (left === 0) break
    shares[i]! += 1
    left -= 1
  }
  return shares
}

/** GST on one line's amount after discount. */
export function lineTax(amount: Paise, rateBp: number, s: TaxSettings): { taxable: Paise; cgst: Paise; sgst: Paise; total: Paise } {
  if (s.gstMode !== 'regular' || rateBp === 0) return { taxable: amount, cgst: 0, sgst: 0, total: amount }
  let taxable: Paise
  let tax: Paise
  if (s.pricesIncludeTax) {
    taxable = divRoundHalfEven(amount * 10000, 10000 + rateBp)
    tax = amount - taxable
  } else {
    taxable = amount
    tax = divRoundHalfEven(amount * rateBp, 10000)
  }
  const cgst = divRoundHalfEven(tax, 2)
  return { taxable, cgst, sgst: tax - cgst, total: taxable + tax }
}

/** Discount: a fixed amount in paise, or a percentage in basis points (1000 = 10%). */
export type Discount = { kind: 'amount'; value: Paise } | { kind: 'percent'; valueBp: number } | null

export function discountAmount(d: Discount, gross: Paise): Paise {
  if (!d) return 0
  if (d.kind === 'amount') return Math.max(0, Math.min(d.value, gross))
  return Math.min(gross, divRoundHalfEven(gross * Math.max(0, d.valueBp), 10000))
}

export function computeBill(cart: CartLine[], s: TaxSettings, discount: Discount = null): { lines: BillLine[]; totals: BillTotals } {
  const gross = cart.map(lineGross)
  const grossTotal = gross.reduce((a, b) => a + b, 0)
  const discounts = allocate(discountAmount(discount, grossTotal), gross)

  const lines: BillLine[] = cart.map((line, i) => {
    const net = gross[i]! - discounts[i]!
    const t = lineTax(net, line.gstRateBp, s)
    return { ...line, gross: gross[i]!, discount: discounts[i]!, ...t }
  })

  const sum = (k: 'discount' | 'taxable' | 'cgst' | 'sgst' | 'total') => lines.reduce((a, l) => a + l[k], 0)
  const beforeRound = sum('total')
  const total = s.roundOff ? divRoundHalfUp(beforeRound, 100) * 100 : beforeRound
  return {
    lines,
    totals: {
      gross: grossTotal,
      discount: sum('discount'),
      taxable: sum('taxable'),
      cgst: sum('cgst'),
      sgst: sum('sgst'),
      roundOff: total - beforeRound,
      total,
    },
  }
}

/** Indian financial year of a moment, as "2627" for 1 Apr 2026 – 31 Mar 2027 (in IST). */
export function financialYear(at: Date): string {
  const ist = new Date(at.getTime() + 330 * 60 * 1000) // UTC+5:30
  const y = ist.getUTCFullYear()
  const start = ist.getUTCMonth() >= 3 ? y : y - 1 // April = month 3
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`
}

/** "2627/00042", or "SG/2627/00042" with a prefix. Numbers restart each financial year. */
export function billNumber(fy: string, seq: number, prefix?: string): string {
  const core = `${fy}/${String(seq).padStart(5, '0')}`
  return prefix ? `${prefix}/${core}` : core
}

/** Change to give back, or null when the cash isn't enough. */
export function changeDue(cashPart: Paise, tendered: Paise): Paise | null {
  return tendered >= cashPart ? tendered - cashPart : null
}
