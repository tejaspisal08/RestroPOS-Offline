import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, HandCoins, Search } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import BillActions from '../components/BillActions'
import Modal from '../components/Modal'
import { dayInput, dayStart, nextDay } from '../core/format'
import { formatRupees } from '../core/money'
import type { Bill, CreditPayment, Shop } from '../core/types'
import { billsBetween, cancelBill } from '../db/bills'
import { db } from '../db/db'
import { creditDue, settleCredit, udhaarDue, unsettleCredit } from '../db/udhaar'

/** A search looks through every day; it stops here so a phone stays quick */
const SEARCH_LIMIT = 100

type Filter = 'all' | 'cash' | 'upi' | 'card' | 'credit' | 'cancelled'
const FILTERS: Filter[] = ['all', 'cash', 'upi', 'card', 'credit', 'cancelled']
/** Cancelled bills only under "Cancelled"; a split bill under each way it was paid */
const matches = (b: Bill, f: Filter) =>
  f === 'all' || (f === 'cancelled' ? b.status === 'cancelled' : b.status !== 'cancelled' && b.payments.some((p) => p.mode === f))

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
  const [filter, setFilter] = useState<Filter>('all')
  const [showDue, setShowDue] = useState(false)
  // Udhaar paid back, by bill: for the "Due" / "Paid back" tags and the bill sheet
  const settled = useLiveQuery(async () => new Map((await db.creditPayments.toArray()).map((p) => [p.billId, p])), [], new Map<string, CreditPayment>())
  const debtors = useLiveQuery(() => udhaarDue(), [], [])
  const totalDue = debtors.reduce((sum, d) => sum + d.due, 0)

  const found = useLiveQuery(async () => {
    const q = query.trim()
    if (q) return (await db.bills.orderBy('createdAt').reverse().filter((b) => b.number.includes(q) || !!b.customer?.phone?.includes(q) || !!b.customer?.name?.toLowerCase().includes(q.toLowerCase())).limit(SEARCH_LIMIT).toArray())
    const from = dayStart(day)
    return billsBetween(from, nextDay(from))
  }, [day, query], [])
  const bills = found.filter((b) => matches(b, filter))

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

  // Udhaar paid back: recorded beside the bill (never written into it), with Undo for a wrong tap
  const markPaid = async (bill: Bill, mode: CreditPayment['mode']) => {
    try {
      const payment = await settleCredit(bill.id, mode)
      toast(
        (shown) => (
          <span className="flex items-center gap-3">
            {t('udhaar.marked')}
            <button className="btn-secondary min-h-11 px-4" onClick={() => { void unsettleCredit(payment.id); toast.dismiss(shown.id) }}>{t('common.undo')}</button>
          </span>
        ),
        { duration: 5000 },
      )
    } catch (err) {
      toast.error((err as Error).message)
    }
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
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t('nav.bills')}</h1>
        {/* Who still owes, across every day */}
        {totalDue > 0 && (
          <button className="btn-secondary border-amber-300 bg-amber-50 text-amber-900" onClick={() => setShowDue(true)}>
            <HandCoins size={18} />{t('udhaar.dueButton', { amount: formatRupees(totalDue) })}
          </button>
        )}
      </div>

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
        <div className="chip-row flex gap-2 overflow-x-auto pb-1 pr-6">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? 'chip-on' : 'chip'} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? t('billing.all') : f === 'cancelled' ? t('bills.cancelledTag') : t(`pay.${f}`)}
            </button>
          ))}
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
              <p className="font-semibold">
                {b.number} {b.status === 'cancelled' && <span className="ml-1 rounded bg-red-100 px-1.5 text-xs font-bold text-red-800">{t('bills.cancelledTag')}</span>}
                {b.status !== 'cancelled' && creditDue(b) > 0 && (settled.has(b.id)
                  ? <span className="ml-1 rounded bg-green-100 px-1.5 text-xs font-bold text-green-800">{t('udhaar.paidTag')}</span>
                  : <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs font-bold text-amber-900">{t('udhaar.dueTag')}</span>)}
              </p>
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
          {open.status === 'paid' && creditDue(open) > 0 && <UdhaarPanel bill={open} payment={settled.get(open.id)} onPaid={(mode) => void markPaid(open, mode)} />}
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

      {showDue && (
        <Modal title={t('udhaar.title')} onClose={() => setShowDue(false)}>
          {debtors.length === 0 && <p className="muted text-center">{t('udhaar.none')}</p>}
          <div className="space-y-3">
            {debtors.map((d) => (
              <section key={d.key} className="card p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 font-semibold">{d.name || t('udhaar.noName')}{d.phone ? <span className="muted font-normal"> · {d.phone}</span> : ''}</p>
                  <p className="shrink-0 text-lg font-bold">{formatRupees(d.due)}</p>
                </div>
                <div className="mt-2 space-y-1">
                  {d.bills.map((b) => (
                    <button key={b.id} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm hover:bg-black/5"
                      onClick={() => { setShowDue(false); setOpen(b) }}>
                      <span>{b.number} · {date(b)}</span><span className="font-semibold">{formatRupees(creditDue(b))}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}

/** On an udhaar bill: what is due and "Mark as paid", or when and how it was paid back */
function UdhaarPanel({ bill, payment, onPaid }: { bill: Bill; payment?: CreditPayment; onPaid: (mode: CreditPayment['mode']) => void }) {
  const { t, i18n } = useTranslation()
  const [asking, setAsking] = useState(false)
  if (payment) {
    const when = new Date(payment.at).toLocaleDateString(`${i18n.language}-IN`, { day: 'numeric', month: 'short', year: 'numeric' })
    return <p className="mb-3 rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-800">{t('udhaar.paidBack', { amount: formatRupees(payment.amount), date: when, mode: t(`pay.${payment.mode}`) })}</p>
  }
  return (
    <div className="mb-3 rounded-lg bg-amber-50 p-3">
      <p className="font-semibold text-amber-900">{t('udhaar.due', { amount: formatRupees(creditDue(bill)) })}</p>
      {asking ? (
        <div className="mt-2">
          <p className="mb-2 text-sm">{t('udhaar.howPaid')}</p>
          <div className="grid grid-cols-3 gap-2">
            {(['cash', 'upi', 'card'] as const).map((m) => (
              <button key={m} className="btn-primary" onClick={() => { setAsking(false); onPaid(m) }}>{t(`pay.${m}`)}</button>
            ))}
          </div>
          <button className="btn-secondary mt-2 w-full" onClick={() => setAsking(false)}>{t('common.cancel')}</button>
        </div>
      ) : (
        <button className="btn-secondary mt-2 w-full" onClick={() => setAsking(true)}><HandCoins size={18} />{t('udhaar.markPaid')}</button>
      )}
    </div>
  )
}
