// Plain-text bill, laid out for a 58 mm (32 columns) or 80 mm (48 columns) thermal
// printer. The same text goes to WhatsApp/SMS and to ESC/POS printers over Bluetooth,
// USB or the network.
import { changeDue } from './billing'
import { formatRupees } from './money'
import type { Bill, BillLine, Shop } from './types'

const money = (p: number) => formatRupees(p, { symbol: false })

function quantityText(l: BillLine): string {
  if (l.sellBy === 'weight') return l.quantity >= 1000 ? `${(l.quantity / 1000).toFixed(3).replace(/\.?0+$/, '')} kg` : `${l.quantity} g`
  return `${l.quantity} x ${money(l.unitPrice)}`
}

function row(left: string, right: string, width: number): string {
  const room = width - right.length - 1
  const l = left.length > room ? left.slice(0, room) : left
  return l + ' '.repeat(width - l.length - right.length) + right
}

function center(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width)
  return ' '.repeat(Math.floor((width - text.length) / 2)) + text
}

function wrap(text: string, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let lineText = ''
    for (const word of para.split(' ')) {
      if ((lineText + ' ' + word).trim().length > width) {
        if (lineText) out.push(lineText)
        lineText = word
      } else lineText = (lineText + ' ' + word).trim()
    }
    out.push(lineText)
  }
  return out
}

export function receiptText(bill: Bill, shop: Shop, width = shop.paperWidth === 80 ? 48 : 32): string {
  const rule = '-'.repeat(width)
  const out: string[] = []
  out.push(center(shop.name.toUpperCase(), width))
  if (shop.address) wrap(shop.address, width).forEach((l) => out.push(center(l, width)))
  if (shop.phone) out.push(center(`Ph: ${shop.phone}`, width))
  if (shop.gstMode !== 'none' && shop.gstin) out.push(center(`GSTIN: ${shop.gstin}`, width))
  if (shop.fssai) out.push(center(`FSSAI: ${shop.fssai}`, width))
  out.push(center(bill.gstMode === 'regular' ? 'TAX INVOICE' : 'BILL OF SUPPLY', width))
  if (bill.status === 'cancelled') out.push(center('*** CANCELLED ***', width))
  out.push(rule)
  const when = new Date(bill.createdAt)
  out.push(row(`Bill: ${bill.number}`, when.toLocaleDateString('en-IN'), width))
  out.push(row('', when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }), width))
  if (bill.table) out.push(`Table: ${bill.table}`)
  if (bill.customer?.name || bill.customer?.phone) out.push(`Customer: ${[bill.customer.name, bill.customer.phone].filter(Boolean).join(' ')}`)
  out.push(rule)

  for (const l of bill.lines) {
    const name = l.portionLabel ? `${l.name} (${l.portionLabel})` : l.name
    out.push(...wrap(name, width))
    out.push(row(`  ${quantityText(l)}`, money(l.gross), width))
  }
  out.push(rule)

  const t = bill.totals
  out.push(row('Subtotal', money(t.gross), width))
  if (t.discount) out.push(row('Discount', `-${money(t.discount)}`, width))
  if (bill.gstMode === 'regular' && t.cgst + t.sgst > 0) {
    out.push(row('Taxable value', money(t.taxable), width))
    for (const rate of [...new Set(bill.lines.filter((l) => l.cgst + l.sgst > 0).map((l) => l.gstRateBp))].sort((a, b) => a - b)) {
      const ls = bill.lines.filter((l) => l.gstRateBp === rate)
      const half = (rate / 200).toString()
      out.push(row(`CGST ${half}%`, money(ls.reduce((a, l) => a + l.cgst, 0)), width))
      out.push(row(`SGST ${half}%`, money(ls.reduce((a, l) => a + l.sgst, 0)), width))
    }
    if (bill.pricesIncludeTax) out.push('(Prices include GST)')
  }
  if (t.roundOff) out.push(row('Round off', `${t.roundOff > 0 ? '+' : ''}${money(t.roundOff)}`, width))
  out.push(row('TOTAL', formatRupees(t.total), width))
  out.push(rule)

  const modeName: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', credit: 'Credit (pay later)' }
  for (const p of bill.payments) out.push(row(modeName[p.mode] ?? p.mode, money(p.amount), width))
  const cash = bill.payments.find((p) => p.mode === 'cash')
  const change = cash && bill.cashTendered ? changeDue(cash.amount, bill.cashTendered) : null
  if (bill.cashTendered && change) {
    out.push(row('Cash given', money(bill.cashTendered), width))
    out.push(row('Change', money(change), width))
  }
  if (bill.gstMode === 'composition') {
    out.push(rule)
    wrap('Composition taxable person, not eligible to collect tax on supplies', width).forEach((l) => out.push(l))
  }
  out.push(rule)
  wrap(shop.billFooter || 'Thank you! Visit again.', width).forEach((l) => out.push(center(l, width)))
  return out.join('\n')
}
