// Getting a bill to the customer from the browser: the device's print dialog (any printer
// the PC or phone knows: USB thermal, Wi-Fi, PDF) and WhatsApp/SMS. The Android and
// Windows apps also print directly (src/platform).

/** 58 or 80, whatever was stored: the value goes into printed HTML, so never trust it raw. */
export const safePaperWidth = (w: unknown): 58 | 80 => (w === 80 ? 80 : 58)

/** For text placed inside an HTML element (the receipt <pre>) */
export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Print pages load nothing and run nothing: only their own inline style. */
export const PRINT_PAGE_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`

/** Prints receipt text on a narrow page sized for a 58 mm or 80 mm roll. */
export function printReceipt(text: string, paperWidth: 58 | 80): void {
  const width = safePaperWidth(paperWidth)
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) return
  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8">${PRINT_PAGE_CSP}<title>Bill</title><style>
    @page { size: ${width}mm auto; margin: 2mm; }
    body { margin: 0; }
    pre { font: ${width === 80 ? 12 : 11}px/1.3 "Courier New", monospace; white-space: pre-wrap; margin: 0; }
  </style></head><body><pre>${escapeHtml(text)}</pre></body></html>`)
  doc.close()
  const done = () => setTimeout(() => frame.remove(), 1000)
  win.onafterprint = done
  setTimeout(() => {
    win.focus()
    win.print()
    done()
  }, 50)
}

/** Indian mobile numbers → 91XXXXXXXXXX; null if it doesn't look like one */
export function normalisePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`
  if (/^91[6-9]\d{9}$/.test(digits)) return digits
  if (/^0[6-9]\d{9}$/.test(digits)) return `91${digits.slice(1)}`
  return null
}

/** Opens WhatsApp with the bill typed in. Without internet WhatsApp sends it once online. */
export function whatsappLink(text: string, phone?: string): string {
  const to = phone ? normalisePhone(phone) : null
  return `https://wa.me/${to ?? ''}?text=${encodeURIComponent('```\n' + text + '\n```')}`
}

/** SMS needs no internet at all. */
export function smsLink(text: string, phone?: string): string {
  const to = phone ? normalisePhone(phone) : null
  return `sms:${to ? '+' + to : ''}?body=${encodeURIComponent(text)}`
}

export function downloadFile(name: string, content: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
