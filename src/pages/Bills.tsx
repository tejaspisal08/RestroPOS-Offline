import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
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

/** A search looks through every day; it stops here so a phone stays quick */
const SEARCH_LIMIT = 100

export default function Bills({ shop }: { shop: Shop }) {
  const { t, i18n } = useTranslation()
  const locale = `${i18n.language}-IN`
  const today = dayInput(new Date())
  const [day, setDay] = useState(today)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Bill | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const searching = query.trim() !== ''

  const bills = useLiveQuery(async () => {
    const q = query.trim()
    if (q) return (await db.bills.orderBy('createdAt').reverse().filter((b) => b.number.includes(q) || !!b.customer?.phone?.includes(q) || !!b.customer?.name?.toLowerCase().includes(q.toLowerCase())).limit(SEARCH_LIMIT).toArray())
    const from = dayStart(day)
    return billsBetween(from, nextDay(from))
  }, [day, query], [])

  const doCancel = async () => {
    if (!open) return
    try {
      await cancelBill(open.id, reason)
      toast.success(t('bills.cancelled'))
      setOpen({ ...open, status: 'cancelled', cancelled: { at: new Date().toISOString(), reason: reason.trim() } })
      setCancelling(false)
      setReason('')
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  const close = () => {
    setOpen(null)
    setCancelling(false)
    setReason('')
  }

  /** One day earlier or later; never past today */
  const step = (by: -1 | 1) => {
    const d = dayStart(day)
    d.setDate(d.getDate() + by)
    const next = dayInput(d)
    if (next <= today) setDay(next)
  }

  const modeLabel = (b: Bill) => b.payments.map((p) => t(`pay.${p.mode}`)).join(' + ')
  const time = (b: Bill) => new Date(b.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const date = (b: Bill) => new Date(b.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  // The day at a glance: what was sold (paid bills) and how many were cancelled
  const paid = bills.filter((b) => b.status !== 'cancelled')
  const cancelledCount = bills.length - paid.length
  const dayTotal = paid.reduce((sum, b) => sum + b.totals.total, 0)

  return (
    <div className="mx-auto max-w-3xl p-3">
      <h1 className="mb-3 text-xl font-bold">{t('nav.bills')}</h1>

      <div className="mb-3 space-y-2">
        {/* While searching, every day is searched: the day picker steps aside and says so */}
        {!searching && (
          <div className="flex items-center gap-2">
            <button className="btn-secondary h-12 w-12 shrink-0 p-0" onClick={() => step(-1)} aria-label={t('bills.prevDay')}><ChevronLeft size={20} /></button>
            <div className="min-w-0 flex-1">
              <label className="sr-only" htmlFor="bills-day">{t('bills.day')}</label>
              <input id="bills-day" type="date" className="input" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
            </div>
            <button className="btn-secondary h-12 w-12 shrink-0 p-0" onClick={() => step(1)} disabled={day >= today} aria-label={t('bills.nextDay')}><ChevronRight size={20} /></button>
            {day !== today && <button className="btn-secondary shrink-0" onClick={() => setDay(today)}>{t('bills.today')}</button>}
          </div>
        )}
        <div className="relative">
          <Search className="muted absolute left-3 top-3" size={20} aria-hidden />
          <label className="sr-only" htmlFor="bills-search">{t('bills.search')}</label>
          <input id="bills-search" className="input pl-10" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('bills.search')} />
        </div>
        <p className="muted text-sm" role="status">
          {searching
            ? <>{t('bills.allDays')} · {t('bills.found', { count: bills.length })}{bills.length >= SEARCH_LIMIT ? ` · ${t('bills.capped', { count: SEARCH_LIMIT })}` : ''}</>
            : bills.length > 0 && (
              <>
                {day === today ? `${t('bills.today')} · ` : ''}{t('reports.billsCount', { count: paid.length })} · <span className="font-semibold text-[color:var(--text)]">{formatRupees(dayTotal)}</span>
                {cancelledCount > 0 ? ` · ${t('reports.cancelledCount', { count: cancelledCount })}` : ''}
              </>
            )}
        </p>
      </div>

      <div className="space-y-2">
        {bills.map((b) => (
          // Full contrast for cancelled bills: the tag and the struck-through amount say it
          <button key={b.id} onClick={() => setOpen(b)} className="card flex w-full items-center gap-3 p-3 text-left">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{b.number} {b.status === 'cancelled' && <span className="ml-1 rounded bg-red-100 px-1.5 text-xs font-bold text-red-800">{t('bills.cancelledTag')}</span>}</p>
              <p className="muted truncate text-sm">
                {searching ? `${date(b)}, ` : ''}{time(b)} · {modeLabel(b)}
                {b.table ? ` · ${b.table}` : ''}
                {b.customer?.name ? ` · ${b.customer.name}` : ''}
              </p>
            </div>
            <span className={`text-lg font-bold ${b.status === 'cancelled' ? 'text-red-800 line-through' : ''}`}>{formatRupees(b.totals.total)}</span>
          </button>
        ))}
        {bills.length === 0 && <p className="muted mt-10 text-center">{searching ? t('bills.noMatch') : t('bills.noneDay')}</p>}
      </div>

      {open && (
        <Modal title={open.number} onClose={close}>
          {/* What this bill is, before the receipt: when, how much, how paid, and whether it stands */}
          <p className="mb-3 text-sm">
            <span className="font-semibold">{date(open)}, {time(open)}</span> · {formatRupees(open.totals.total)} · {modeLabel(open)}
            {open.customer?.name ? ` (${open.customer.name})` : ''}
            {open.table ? ` · ${open.table}` : ''}
          </p>
          {open.cancelled && (
            <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800">{t('bills.cancelledReason', { reason: open.cancelled.reason })}</p>
          )}
          <BillActions bill={open} shop={shop} />
          {open.status === 'paid' && !cancelling && (
            <button className="btn-secondary mt-3 w-full text-red-700" onClick={() => setCancelling(true)}>{t('bills.cancel')}</button>
          )}
          {cancelling && (
            <div className="mt-3 space-y-2">
              <label className="label" htmlFor="cancel-reason">{t('bills.reason')}</label>
              <input id="cancel-reason" className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
              <p className="muted text-sm">{t('bills.cancelHint')}</p>
              {/* A way back out that keeps the sheet open */}
              <div className="flex gap-2">
                <button className="btn-secondary flex-1" onClick={() => { setCancelling(false); setReason('') }}>{t('bills.keep')}</button>
                <button className="btn-danger flex-1" disabled={!reason.trim()} onClick={doCancel}>{t('bills.confirmCancel')}</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
