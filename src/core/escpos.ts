// ESC/POS: the command set almost every 58/80 mm thermal printer understands
// (Epson-compatible; the cheap Bluetooth printers too). Used for Bluetooth and
// network printers. Printers that Windows has a driver for print through the driver.
//
// Thermal printers print ASCII reliably; Devanagari and "₹" are not in their code
// pages, so the receipt is sent as plain ASCII ("₹" becomes "Rs.", Hindi/Marathi words
// are written in Latin letters by core/translit.ts).
import { transliterate } from './translit'

const ESC = 0x1b
const GS = 0x1d
const LF = 0x0a

/** Replace characters a thermal printer can't print. */
export function toPrinterText(s: string): string {
  // Hindi/Marathi names (typed by the owner, or the translated starter menu, table names
  // and Half/Full) in Latin letters: the printer would print each one as "?"
  return transliterate(s)
    .replace(/₹/g, 'Rs.')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/×/g, 'x')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .replace(/[^\x20-\x7e\n]/g, '?')
}

export interface EscposOptions {
  /** Cut the paper at the end (printers without a cutter ignore it) */
  cut?: boolean
  /** Blank lines before cutting so the bill clears the tear bar */
  feed?: number
}

/**
 * Receipt text (from receiptText) → printer bytes. The first line (shop name) is printed
 * bold and double height; the TOTAL line bold.
 */
export function escposReceipt(text: string, opts: EscposOptions = {}): Uint8Array {
  const { cut = true, feed = 4 } = opts
  const out: number[] = [ESC, 0x40, ESC, 0x74, 0x00] // initialise; code page PC437
  const push = (s: string) => {
    for (const ch of toPrinterText(s)) out.push(ch.charCodeAt(0))
  }
  const lines = text.split('\n')
  lines.forEach((line, i) => {
    if (i === 0) {
      out.push(ESC, 0x61, 0x01, ESC, 0x45, 0x01, GS, 0x21, 0x01) // centre, bold, double height
      push(line.trim())
      out.push(LF, GS, 0x21, 0x00, ESC, 0x45, 0x00, ESC, 0x61, 0x00) // back to normal, left
      return
    }
    const bold = /^TOTAL\b/.test(line)
    if (bold) out.push(ESC, 0x45, 0x01)
    push(line)
    out.push(LF)
    if (bold) out.push(ESC, 0x45, 0x00)
  })
  out.push(ESC, 0x64, Math.max(0, Math.min(feed, 10))) // feed n lines
  if (cut) out.push(GS, 0x56, 0x42, 0x00) // partial cut
  return Uint8Array.from(out)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}
