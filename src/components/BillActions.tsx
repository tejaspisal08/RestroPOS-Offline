import { MessageCircle, MessageSquareText, Printer } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { receiptText } from '../core/receipt'
import type { Bill, Shop } from '../core/types'
import { openLink, printBill } from '../platform'
import { smsLink, whatsappLink } from '../print/output'

/** Bill preview plus print / WhatsApp / SMS. */
export default function BillActions({ bill, shop }: { bill: Bill; shop: Shop }) {
  const { t } = useTranslation()
  const [printing, setPrinting] = useState(false)
  const text = receiptText(bill, shop)
  const phone = bill.customer?.phone

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <div>
      <pre className="mx-auto mb-4 max-h-80 overflow-auto rounded-lg border bg-[#fffdf9] p-3 text-[12px] leading-snug" style={{ borderColor: 'var(--border)', width: 'fit-content' }}>{text}</pre>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-secondary flex-col py-3" disabled={printing} onClick={() => run(async () => {
          setPrinting(true)
          try { await printBill(bill, shop) } finally { setPrinting(false) }
        })}>
          <Printer size={22} />{t('bill.print')}
        </button>
        <button className="btn-secondary flex-col py-3" onClick={() => run(() => openLink(whatsappLink(text, phone)))}>
          <MessageCircle size={22} className="text-green-600" />WhatsApp
        </button>
        <button className="btn-secondary flex-col py-3" onClick={() => run(() => openLink(smsLink(text, phone)))}>
          <MessageSquareText size={22} />SMS
        </button>
      </div>
    </div>
  )
}
