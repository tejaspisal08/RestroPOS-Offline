// UPI payment QR codes, generated on the device (no internet, no payment gateway).
// Any UPI app (GPay, PhonePe, Paytm, BHIM) scanning the code opens a payment to the
// shop's UPI ID with the amount filled in. The shop checks the payment on its own
// phone: the app can't confirm it offline.
import type { Paise } from './money'

/** name@bank, e.g. "sharmasweets@okaxis" or "9876543210@ybl" */
export function isValidUpiId(id: string): boolean {
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/.test(id.trim())
}

export function upiPaymentUri(opts: { upiId: string; payeeName: string; amount: Paise; note?: string }): string {
  const params = new URLSearchParams({
    pa: opts.upiId.trim(),
    pn: opts.payeeName.slice(0, 50),
    am: (opts.amount / 100).toFixed(2),
    cu: 'INR',
  })
  if (opts.note) params.set('tn', opts.note.slice(0, 50))
  // UPI apps expect %20 for spaces, not "+"
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`
}
