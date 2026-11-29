import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import BillActions from '../components/BillActions'
import Modal from '../components/Modal'
import { dayInput, dayStart, nextDay } from '../core/format'
import { formatRupees } from '../core/money'
import type { Bill, Shop } from '../core/types'
import { billsBetween, cancelBill } from '../db/bills'
import { db } from '../db/db'


export default function Bills({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const [day, setDay] = useState(dayInput(new Date()))
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Bill | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')

  const bills = useLiveQuery(async () => {
    const q = query.trim()
    if (q) return (await db.bills.orderBy('createdAt').reverse().filter((b) => b.number.includes(q) || !!b.customer?.phone?.includes(q) || !!b.customer?.name?.toLowerCase().includes(q.toLowerCase())).limit(100).toArray())
    const from = dayStart(day)
    return billsBetween(from, nextDay(from))
  }, [day, query], [])

  const doCancel = async () => {
    if (!open) return
    try {
      await cancelBill(open.id, reason)
      toast.success(t('bills.cancelled'))
      setOpen({ ...open, status: 'cancelled' })
      setCancelling(false)
      setReason('')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const modeLabel = (b: Bill) => b.payments.map((p) => t(`pay.${p.mode}`)).join(' + ')

  return (
    <div className="mx-auto max-w-3xl p-3">
      <div className="mb-3 flex gap-2">
        <input type="date" className="input w-auto" value={day} onChange={(e) => { setDay(e.target.value); setQuery('') }} max={dayInput(new Date())} />
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('bills.search')} />
      </div>
      <div className="space-y-2">
        {bills.map((b) => (
          <button key={b.id} onClick={() => setOpen(b)} className={`card flex w-full items-center gap-3 p-3 text-left ${b.status === 'cancelled' ? 'opacity-60' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{b.number} {b.status === 'cancelled' && <span className="ml-1 rounded bg-red-100 px-1.5 text-xs text-red-700">{t('bills.cancelledTag')}</span>}</p>
              <p className="muted truncate text-sm">
                {new Date(b.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {modeLabel(b)}
                {b.table ? ` · ${b.table}` : ''}
                {b.customer?.name ? ` · ${b.customer.name}` : ''}
              </p>
            </div>
            <span className={`text-lg font-bold ${b.status === 'cancelled' ? 'line-through' : ''}`}>{formatRupees(b.totals.total)}</span>
          </button>
        ))}
        {bills.length === 0 && <p className="muted mt-10 text-center">{t('bills.none')}</p>}
      </div>

      {open && (
        <Modal title={open.number} onClose={() => { setOpen(null); setCancelling(false) }}>
          <BillActions bill={open} shop={shop} />
          {open.status === 'paid' && !cancelling && (
            <button className="btn-secondary mt-3 w-full text-red-600" onClick={() => setCancelling(true)}>{t('bills.cancel')}</button>
          )}
          {cancelling && (
            <div className="mt-3 space-y-2">
              <input className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('bills.reason')} />
              <p className="muted text-sm">{t('bills.cancelHint')}</p>
              <button className="btn-danger w-full" disabled={!reason.trim()} onClick={doCancel}>{t('bills.confirmCancel')}</button>
            </div>
          )}
          {open.cancelled && <p className="mt-3 text-sm text-red-700">{t('bills.cancelledReason', { reason: open.cancelled.reason })}</p>}
        </Modal>
      )}
    </div>
  )
}
