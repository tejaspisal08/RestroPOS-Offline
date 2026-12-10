import { UserPlus } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { Discount } from '../core/billing'
import { formatRupees, parseRupees, type Paise } from '../core/money'
import type { Bill, CartLine, DiningTable, Payment, PaymentMode, Shop } from '../core/types'
import { hasMouse } from '../core/pointer'
import { upiPaymentUri } from '../core/upi'
import { saveBill } from '../db/bills'
import Modal from './Modal'

type Mode = PaymentMode | 'split'
const MODES: Mode[] = ['cash', 'upi', 'card', 'credit', 'split']

/** Notes a customer is likely to hand over for this amount */
function quickCash(total: Paise): Paise[] {
  const r = Math.ceil(total / 100)
  const options = new Set<number>([r])
  for (const step of [10, 50, 100, 500, 2000]) options.add(Math.ceil(r / step) * step)
  return [...options].sort((a, b) => a - b).slice(0, 5).map((x) => x * 100)
}

export default function PayDialog({ shop, cart, discount, total, table, onPaid, onClose }: {
  shop: Shop; cart: CartLine[]; discount: Discount; total: Paise; table?: DiningTable; onPaid: (b: Bill) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<Mode>('cash')
  const [tendered, setTendered] = useState('')
  const [split, setSplit] = useState({ cash: '', upi: '', card: '' })
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  // Name and phone are needed for udhaar; otherwise only on request (WhatsApp/SMS bill)
  const [askCustomer, setAskCustomer] = useState(false)
  const showCustomer = mode === 'credit' || askCustomer || !!name || !!phone // never hide what will be saved
  const [busy, setBusy] = useState(false)

  const tenderedPaise = parseRupees(tendered) ?? 0
  const change = tenderedPaise - total
  const splitPaid = (['cash', 'upi', 'card'] as const).reduce((a, m) => a + (parseRupees(split[m]) ?? 0), 0)
  const splitLeft = total - splitPaid

  const payments = (): Payment[] =>
    mode === 'split'
      ? (['cash', 'upi', 'card'] as const).map((m) => ({ mode: m, amount: parseRupees(split[m]) ?? 0 })).filter((p) => p.amount > 0)
      : [{ mode, amount: total }]

  const canPay =
    !busy &&
    (mode !== 'split' || splitLeft === 0) &&
    (mode !== 'credit' || !!(name.trim() || phone.trim())) &&
    (mode !== 'cash' || !tendered || tenderedPaise >= total)

  const pay = async () => {
    setBusy(true)
    try {
      const bill = await saveBill({
        cart, discount, payments: payments(),
        cashTendered: mode === 'cash' && tenderedPaise > total ? tenderedPaise : undefined,
        customer: name.trim() || phone.trim() ? { name: name.trim() || undefined, phone: phone.trim() || undefined } : undefined,
        table: table ? { id: table.id, name: table.name } : undefined,
      })
      onPaid(bill)
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`${table ? `${table.name} · ` : ''}${t('pay.title')} ${formatRupees(total)}`}
      onClose={onClose}
      footer={
        <button type="submit" form="pay-form" className="btn-primary w-full py-4 text-lg" disabled={!canPay}>
          {mode === 'upi' ? t('pay.upiReceived') : t('pay.confirm')}
        </button>
      }
    >
      {/* A form: Enter in any of these boxes (cash given, split amounts, customer) confirms */}
      <form id="pay-form" onSubmit={(e) => { e.preventDefault(); if (canPay) void pay() }}>
      <div className="mb-4 grid grid-cols-5 gap-1.5">
        {MODES.map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`${mode === m ? 'btn-primary' : 'btn-secondary'} px-1 py-3 text-sm`}>{t(`pay.${m}`)}</button>
        ))}
      </div>

      {mode === 'cash' && (
        <div>
          <span className="label">{t('pay.cashGiven')}</span>
          <div className="mb-2 flex flex-wrap gap-2">
            {quickCash(total).map((c) => (
              <button key={c} type="button" className="btn-secondary" onClick={() => setTendered(String(c / 100))}>{formatRupees(c, { decimals: false })}</button>
            ))}
          </div>
          <input className="input text-xl" inputMode="decimal" autoFocus={hasMouse()} value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={t('pay.optional')} />
          {tendered && (
            <p className={`mt-2 text-xl font-bold ${change < 0 ? 'text-red-600' : 'text-green-700'}`}>
              {change < 0 ? t('pay.short', { amount: formatRupees(-change) }) : t('pay.change', { amount: formatRupees(change) })}
            </p>
          )}
        </div>
      )}

      {mode === 'upi' && (
        <div className="text-center">
          {shop.upiId ? (
            <>
              <div className="inline-block rounded-xl bg-white p-3 shadow">
                <QRCodeSVG value={upiPaymentUri({ upiId: shop.upiId, payeeName: shop.name, amount: total, note: shop.name })} size={220} level="M" />
              </div>
              <p className="mt-2 text-sm">{shop.upiId}</p>
              <p className="muted mt-1 text-sm">{t('pay.upiCheck')}</p>
            </>
          ) : (
            <p className="muted">{t('pay.noUpi')}</p>
          )}
        </div>
      )}

      {mode === 'split' && (
        <div className="space-y-2">
          {(['cash', 'upi', 'card'] as const).map((m) => (
            <div key={m} className="flex items-center gap-2">
              <span className="w-16 font-semibold">{t(`pay.${m}`)}</span>
              <input className="input" inputMode="decimal" value={split[m]} onChange={(e) => setSplit({ ...split, [m]: e.target.value })} />
              <button type="button" className="btn-secondary px-2 text-sm" onClick={() => setSplit({ ...split, [m]: String(((parseRupees(split[m]) ?? 0) + Math.max(0, splitLeft)) / 100) })}>{t('pay.rest')}</button>
            </div>
          ))}
          <p className={`font-semibold ${splitLeft === 0 ? 'text-green-700' : 'text-red-600'}`}>
            {splitLeft === 0 ? t('pay.splitOk') : t('pay.splitLeft', { amount: formatRupees(splitLeft) })}
          </p>
        </div>
      )}

      {showCustomer ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="pay-name">{t('pay.customerName')}{mode === 'credit' ? ' *' : ''}</label>
              <input id="pay-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus={mode !== 'credit'} />
            </div>
            <div>
              <label className="label" htmlFor="pay-phone">{t('pay.customerPhone')}{mode === 'credit' ? ' *' : ''}</label>
              <input id="pay-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          {mode === 'credit' && <p className="muted mt-1 text-sm">{t('pay.creditHint')}</p>}
        </>
      ) : (
        <button type="button" className="btn-secondary mt-4 w-full" onClick={() => setAskCustomer(true)}>
          <UserPlus size={18} />{t('pay.addCustomer')}
        </button>
      )}
      </form>
    </Modal>
  )
}
