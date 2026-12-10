import { describe, expect, it } from 'vitest'
import { computeBill } from '../core/billing'
import { receiptText } from '../core/receipt'
import type { Bill, Shop } from '../core/types'
import { isValidUpiId, upiPaymentUri } from '../core/upi'
import { receiptHtml } from '../platform'
import { escapeHtml, normalisePhone, safePaperWidth, smsLink, whatsappLink } from './output'

const shop: Shop = {
  id: 'shop', name: 'Sharma Sweets', type: 'sweets', gstMode: 'regular', gstin: '27AAPFU0939F1ZV',
  pricesIncludeTax: true, roundOff: true, paperWidth: 58, language: 'en', createdAt: '', phone: '9876543210',
}

function bill(): Bill {
  const { lines, totals } = computeBill(
    [
      { key: 'a', itemId: 'k', name: 'Kaju katli', sellBy: 'weight', unitPrice: 120000, quantity: 250, gstRateBp: 500 },
      { key: 'b', itemId: 's', name: 'Samosa', sellBy: 'piece', unitPrice: 2000, quantity: 3, gstRateBp: 500 },
    ],
    shop,
  )
  return {
    id: 'x', number: '2627/00007', fy: '2627', seq: 7, createdAt: '2026-11-29T10:00:00Z', gstMode: 'regular',
    pricesIncludeTax: true, lines, totals, payments: [{ mode: 'cash', amount: totals.total }], cashTendered: 50000, status: 'paid',
  }
}

describe('receipt', () => {
  it('fits the paper width and shows GST, weight and change', () => {
    const text = receiptText(bill(), shop)
    for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(32)
    expect(text).toContain('TAX INVOICE')
    expect(text).toContain('250 g')
    expect(text).toContain('CGST 2.5%')
    expect(text).toContain('Change')
    expect(text).toContain('₹360.00')
  })
  it('80 mm uses 48 columns; composition shows the legal note', () => {
    const b = { ...bill(), gstMode: 'composition' as const }
    const text = receiptText(b, { ...shop, paperWidth: 80, gstMode: 'composition' })
    expect(Math.max(...text.split('\n').map((l) => l.length))).toBeLessThanOrEqual(48)
    expect(text).toContain('BILL OF SUPPLY')
    expect(text).toContain('Composition taxable person')
    expect(text).not.toContain('CGST')
  })
})

describe('UPI', () => {
  it('validates UPI IDs', () => {
    expect(isValidUpiId('sharmasweets@okaxis')).toBe(true)
    expect(isValidUpiId('9876543210@ybl')).toBe(true)
    expect(isValidUpiId('no-at-sign')).toBe(false)
  })
  it('builds a payment link with the amount', () => {
    const uri = upiPaymentUri({ upiId: 'shop@ybl', payeeName: 'Sharma Sweets', amount: 36000, note: 'Bill 2627/00007' })
    expect(uri).toBe('upi://pay?pa=shop%40ybl&pn=Sharma%20Sweets&am=360.00&cu=INR&tn=Bill%202627%2F00007')
  })
})

describe('sharing', () => {
  it('normalises Indian mobile numbers', () => {
    expect(normalisePhone('98765 43210')).toBe('919876543210')
    expect(normalisePhone('+91-9876543210')).toBe('919876543210')
    expect(normalisePhone('09876543210')).toBe('919876543210')
    expect(normalisePhone('12345')).toBeNull()
  })
  it('builds WhatsApp and SMS links', () => {
    expect(whatsappLink('Hi', '9876543210')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/)
    expect(smsLink('Hi', '9876543210')).toBe('sms:+919876543210?body=Hi')
  })
})

describe('print pages', () => {
  const evil = '58mm auto}</style><img src=x onerror="alert(1)"><style>' as unknown as 58
  it('only ever uses 58 or 80 mm, whatever was stored', () => {
    expect([safePaperWidth(58), safePaperWidth(80), safePaperWidth(evil), safePaperWidth(undefined), safePaperWidth('80')]).toEqual([58, 80, 58, 58, 58])
  })
  it('escapes receipt text and keeps a stored paper width out of the HTML', () => {
    const html = receiptHtml('<b>Samosa</b> & tea', evil)
    expect(html).toContain('&lt;b&gt;Samosa&lt;/b&gt; &amp; tea')
    expect(html).not.toContain('onerror')
    expect(html).toContain('size: 58mm auto')
    expect(html).toContain("default-src 'none'")
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;')
  })
})
