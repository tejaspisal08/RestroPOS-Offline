import { describe, expect, it } from 'vitest'
import { escposReceipt, toPrinterText } from './escpos'
import { transliterate } from './translit'

describe('Devanagari for thermal printers', () => {
  it('reads like the word, with silent "a" dropped', () => {
    expect(transliterate('दाल तड़का')).toBe('Daal Tadkaa')
    expect(transliterate('टेबल 1')).toBe('Tebal 1')
    expect(transliterate('गुलाब जामुन')).toBe('Gulaab Jaamun')
    expect(transliterate('पनीर बटर मसाला')).toBe('Paneer Batar Masaalaa')
    expect(transliterate('चिकन करी')).toBe('Chikan Karee')
    expect(transliterate('बर्फ़ी')).toBe('Barfee')
    expect(transliterate('वड़ा पाव')).toBe('Vadaa Paav')
    expect(transliterate('चहा')).toBe('Chahaa')
    expect(transliterate('हाफ़')).toBe('Haaf')
  })
  it('keeps everything else, and turns Devanagari digits into 0-9', () => {
    expect(transliterate('Samosa x 2 = ₹40')).toBe('Samosa x 2 = ₹40')
    expect(transliterate('टेबल १२')).toBe('Tebal 12')
  })
  it('prints Hindi names instead of question marks', () => {
    expect(toPrinterText('दाल तड़का (हाफ़)  ₹90')).toBe('Daal Tadkaa (Haaf)  Rs.90')
    expect([...escposReceipt('शर्मा ढाबा\nTOTAL 90')].every((b) => b !== '?'.charCodeAt(0))).toBe(true)
  })
})
