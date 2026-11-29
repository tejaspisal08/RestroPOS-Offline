import { MessageCircle, MessageSquareText, Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { receiptText } from '../core/receipt'
import type { Bill, Shop } from '../core/types'
import { printReceipt, smsLink, whatsappLink } from '../print/output'

/** Bill preview plus print / WhatsApp / SMS. */
export default function BillActions({ bill, shop }: { bill: Bill; shop: Shop }) {
  const { t } = useTranslation()
  const text = receiptText(bill, shop)
  const phone = bill.customer?.phone
  return (
    <div>
      <pre className="mx-auto mb-4 max-h-80 overflow-auto rounded-lg border bg-[#fffdf9] p-3 text-[12px] leading-snug" style={{ borderColor: 'var(--border)', width: 'fit-content' }}>{text}</pre>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-secondary flex-col py-3" onClick={() => printReceipt(text, shop.paperWidth)}>
          <Printer size={22} />{t('bill.print')}
        </button>
        <a className="btn-secondary flex-col py-3" href={whatsappLink(text, phone)} target="_blank" rel="noreferrer">
          <MessageCircle size={22} className="text-green-600" />WhatsApp
        </a>
        <a className="btn-secondary flex-col py-3" href={smsLink(text, phone)}>
          <MessageSquareText size={22} />SMS
        </a>
      </div>
    </div>
  )
}
