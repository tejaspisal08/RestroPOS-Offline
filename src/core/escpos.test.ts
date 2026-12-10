import { describe, expect, it } from 'vitest'
import { bytesToBase64, escposReceipt, toPrinterText } from './escpos'

const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes)

describe('ESC/POS', () => {
  it('makes text printable on thermal printers', () => {
    expect(toPrinterText('Total ₹1,200.50 – thanks')).toBe('Total Rs.1,200.50 - thanks')
    expect(toPrinterText('Café 2 × Chai')).toBe('Cafe 2 x Chai')
    expect(toPrinterText('शर्मा')).toBe('Sharmaa') // Devanagari in Latin letters, not "?"
  })

  it('initialises, prints every line and cuts', () => {
    const bytes = escposReceipt('   SHARMA SWEETS\nSamosa   60.00\nTOTAL   ₹60.00', { cut: true })
    expect([...bytes.slice(0, 2)]).toEqual([0x1b, 0x40])
    expect([...bytes.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00])
    const text = ascii(bytes)
    expect(text).toContain('SHARMA SWEETS') // trimmed and centred by the printer
    expect(text).not.toContain('   SHARMA')
    expect(text).toContain('Samosa   60.00\n')
    expect(text).toContain('\x1bE\x01TOTAL   Rs.60.00\n\x1bE\x00') // bold total
  })

  it('can skip the cut for printers without a cutter', () => {
    const bytes = escposReceipt('SHOP\nline', { cut: false })
    expect(ascii(bytes)).not.toContain('\x1dVB')
  })

  it('only sends single-byte values', () => {
    for (const b of escposReceipt('शर्मा स्वीट्स\n₹ १२३')) expect(b).toBeLessThan(256)
  })

  it('base64-encodes for the native bridge', () => {
    expect(bytesToBase64(Uint8Array.from([0x1b, 0x40, 0x41]))).toBe('G0BB')
    const big = new Uint8Array(100_000).fill(65)
    expect(atob(bytesToBase64(big)).length).toBe(100_000)
  })
})
