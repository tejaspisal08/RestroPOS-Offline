// Getting a bill to the customer. Phase 1: the device's print dialog (any printer the
// PC or phone knows: USB thermal, Wi-Fi, PDF) and WhatsApp/SMS. Phase 2 adds direct
// ESC/POS printing over Bluetooth, USB and the network from the Android/Windows apps.

/** Prints receipt text on a narrow page sized for a 58 mm or 80 mm roll. */
export function printReceipt(text: string, paperWidth: 58 | 80): void {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) return
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bill</title><style>
    @page { size: ${paperWidth}mm auto; margin: 2mm; }
    body { margin: 0; }
    pre { font: ${paperWidth === 80 ? 12 : 11}px/1.3 "Courier New", monospace; white-space: pre-wrap; margin: 0; }
  </style></head><body><pre>${escaped}</pre></body></html>`)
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
