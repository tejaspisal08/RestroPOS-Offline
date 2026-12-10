import { describe, expect, it } from 'vitest'
import { allocate, billNumber, changeDue, computeBill, discountAmount, financialYear, gramsForAmount, lineGross, lineTax } from './billing'
import { divRoundHalfEven, divRoundHalfUp, formatRupees, parseRupees } from './money'
import type { CartLine } from './types'

const line = (over: Partial<CartLine>): CartLine => ({
  key: 'k', itemId: 'i', name: 'Item', sellBy: 'piece', unitPrice: 10000, quantity: 1, gstRateBp: 0, ...over,
})
const none = { gstMode: 'none' as const, pricesIncludeTax: true, roundOff: false }
const regularIncl = { gstMode: 'regular' as const, pricesIncludeTax: true, roundOff: false }
const regularExcl = { gstMode: 'regular' as const, pricesIncludeTax: false, roundOff: false }

describe('money', () => {
  it('rounds half to even', () => {
    expect(divRoundHalfEven(5, 2)).toBe(2)
    expect(divRoundHalfEven(7, 2)).toBe(4)
    expect(divRoundHalfEven(10, 3)).toBe(3)
    expect(divRoundHalfEven(-5, 2)).toBe(-2)
  })
  it('rounds bill totals half up', () => {
    expect(divRoundHalfUp(15050, 100)).toBe(151)
    expect(divRoundHalfUp(15049, 100)).toBe(150)
  })
  it('formats with Indian grouping', () => {
    expect(formatRupees(12345650)).toBe('₹1,23,456.50')
    expect(formatRupees(-500)).toBe('-₹5.00')
    expect(formatRupees(4000, { decimals: false })).toBe('₹40')
  })
  it('parses what a cashier types', () => {
    expect(parseRupees('120')).toBe(12000)
    expect(parseRupees('120.5')).toBe(12050)
    expect(parseRupees('₹1,200.05')).toBe(120005)
    expect(parseRupees('12.345')).toBeNull()
    expect(parseRupees('abc')).toBeNull()
  })
})

describe('line amounts', () => {
  it('pieces: price × count', () => {
    expect(lineGross(line({ unitPrice: 2500, quantity: 4 }))).toBe(10000)
  })
  it('weight: price per kg × grams', () => {
    // Kaju katli ₹1,200/kg, 250 g = ₹300
    expect(lineGross(line({ sellBy: 'weight', unitPrice: 120000, quantity: 250 }))).toBe(30000)
    // ₹480/kg, 333 g = ₹159.84
    expect(lineGross(line({ sellBy: 'weight', unitPrice: 48000, quantity: 333 }))).toBe(15984)
  })
  it('rejects zero, negative and fractional quantities', () => {
    expect(() => lineGross(line({ quantity: 0 }))).toThrow()
    expect(() => lineGross(line({ quantity: -1 }))).toThrow()
    expect(() => lineGross(line({ quantity: 1.5 }))).toThrow()
  })
})

describe('GST', () => {
  it('no GST and composition: nothing added, nothing split out', () => {
    expect(lineTax(10500, 500, none)).toEqual({ taxable: 10500, cgst: 0, sgst: 0, total: 10500 })
    expect(lineTax(10500, 500, { ...none, gstMode: 'composition' }).cgst).toBe(0)
  })
  it('inclusive 5%: ₹105 contains ₹100 + ₹2.50 + ₹2.50', () => {
    expect(lineTax(10500, 500, regularIncl)).toEqual({ taxable: 10000, cgst: 250, sgst: 250, total: 10500 })
  })
  it('exclusive 18%: ₹500 cake + ₹45 + ₹45', () => {
    expect(lineTax(50000, 1800, regularExcl)).toEqual({ taxable: 50000, cgst: 4500, sgst: 4500, total: 59000 })
  })
  it('odd tax paise go to SGST, and inclusive totals never change the price', () => {
    const t = lineTax(9999, 1800, regularIncl)
    expect(t.total).toBe(9999)
    expect(t.cgst + t.sgst + t.taxable).toBe(9999)
    expect(Math.abs(t.cgst - t.sgst)).toBeLessThanOrEqual(1)
  })
})

describe('discount', () => {
  it('allocates proportionally and exactly', () => {
    expect(allocate(1000, [3000, 7000])).toEqual([300, 700])
    const shares = allocate(100, [1, 1, 1])
    expect(shares.reduce((a, b) => a + b, 0)).toBe(3) // capped at the amounts
    expect(allocate(10, [3333, 3333, 3334]).reduce((a, b) => a + b, 0)).toBe(10)
  })
  it('never discounts more than the bill', () => {
    expect(discountAmount({ kind: 'amount', value: 99999 }, 5000)).toBe(5000)
    expect(discountAmount({ kind: 'percent', valueBp: 1000 }, 12345)).toBe(1234)
    expect(discountAmount(null, 5000)).toBe(0)
  })
})

describe('computeBill', () => {
  it('sweet shop: weight + pieces, no GST, round-off', () => {
    const { totals } = computeBill(
      [line({ sellBy: 'weight', unitPrice: 48000, quantity: 333 }), line({ unitPrice: 1500, quantity: 2 })],
      { ...none, roundOff: true },
    )
    expect(totals.gross).toBe(18984)
    expect(totals.total).toBe(19000)
    expect(totals.roundOff).toBe(16)
  })
  it('bakery with 18% inclusive and a 10% discount: GST is on the discounted amount', () => {
    const { lines, totals } = computeBill([line({ unitPrice: 59000, gstRateBp: 1800 })], regularIncl, { kind: 'percent', valueBp: 1000 })
    expect(totals.discount).toBe(5900)
    expect(lines[0]!.total).toBe(53100)
    expect(totals.taxable).toBe(45000)
    expect(totals.cgst + totals.sgst).toBe(8100)
    expect(totals.total).toBe(53100)
  })
  it('mixed rates add up line by line', () => {
    const { lines, totals } = computeBill(
      [line({ key: 'a', unitPrice: 10500, gstRateBp: 500 }), line({ key: 'b', unitPrice: 11800, gstRateBp: 1800 })],
      regularIncl,
    )
    expect(lines.map((l) => l.taxable)).toEqual([10000, 10000])
    expect(totals.total).toBe(22300)
    expect(totals.taxable + totals.cgst + totals.sgst).toBe(totals.total)
  })
  it('empty bill is zero', () => {
    expect(computeBill([], none).totals.total).toBe(0)
  })
})

describe('bill numbers', () => {
  it('financial year flips on 1 April, Indian time', () => {
    expect(financialYear(new Date('2026-03-31T18:29:00Z'))).toBe('2526') // 23:59 IST, 31 Mar
    expect(financialYear(new Date('2026-03-31T18:30:00Z'))).toBe('2627') // 00:00 IST, 1 Apr
    expect(financialYear(new Date('2027-01-15T10:00:00Z'))).toBe('2627')
    expect(financialYear(new Date('2099-06-01T00:00:00Z'))).toBe('9900')
  })
  it('formats with optional prefix', () => {
    expect(billNumber('2627', 42)).toBe('2627/00042')
    expect(billNumber('2627', 42, 'SG')).toBe('SG/2627/00042')
  })
  it('change due', () => {
    expect(changeDue(17000, 20000)).toBe(3000)
    expect(changeDue(17000, 10000)).toBeNull()
  })
})

describe('"₹ worth" of a weighed item', () => {
  it('never charges more than the amount asked for', () => {
    const g = gramsForAmount(20000, 48000) // ₹200 of ladoo at ₹480/kg
    expect(g).toBe(416)
    expect(lineGross({ sellBy: 'weight', unitPrice: 48000, quantity: g })).toBe(19968) // ₹199.68, not ₹200.16
    for (const [amount, perKg] of [[5000, 32000], [10000, 120000], [3333, 56000], [100, 48000], [99999, 77700]]) {
      const grams = gramsForAmount(amount!, perKg!)
      expect(lineGross({ sellBy: 'weight', unitPrice: perKg!, quantity: grams })).toBeLessThanOrEqual(amount!)
      expect(lineGross({ sellBy: 'weight', unitPrice: perKg!, quantity: grams + 1 })).toBeGreaterThan(amount! - 1) // and as close as a gram allows
    }
  })
  it('gives nothing for a zero amount or price', () => {
    expect(gramsForAmount(0, 48000)).toBe(0)
    expect(gramsForAmount(20000, 0)).toBe(0)
  })
})

