import { useLiveQuery } from 'dexie-react-hooks'
import { MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dayInput, dayStart, gramsText, nextDay } from '../core/format'
import { formatRupees } from '../core/money'
import { billsBetween } from '../db/bills'
import { salesBuckets, summarise } from '../db/report'
import { creditDue, creditPaymentsBetween } from '../db/udhaar'
import { db } from '../db/db'
import SalesChart from '../components/SalesChart'
import { openLink } from '../platform'
import { whatsappLink } from '../print/output'

type Range = 'today' | 'yesterday' | 'month' | 'custom'
const DAY = 86_400_000

function rangeDates(range: Range, from: string, to: string): [Date, Date] {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'today') return [today, nextDay(today)]
  if (range === 'yesterday') return [new Date(today.getTime() - DAY), today]
  if (range === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), nextDay(today)]
  // Dates picked the wrong way round: use them the right way round (the heading shows which)
  const [a, b] = from <= to ? [from, to] : [to, from]
  return [dayStart(a), nextDay(dayStart(b))]
}

export default function Reports() {
  const { t, i18n } = useTranslation()
  const [range, setRange] = useState<Range>('today')
  const [from, setFrom] = useState(dayInput(new Date()))
  const [to, setTo] = useState(dayInput(new Date()))
  const [start, end] = rangeDates(range, from, to)
  const data = useLiveQuery(async () => {
    const bills = await billsBetween(start, end)
    // Udhaar paid back in this period (its sale was counted on the bill's own day)
    const back = await creditPaymentsBetween(start, end)
    // Of this period's udhaar, what is still owed (paid back any time since counts)
    const settledIds = new Set((await db.creditPayments.where('billId').anyOf(bills.map((b) => b.id)).toArray()).map((p) => p.billId))
    const stillDue = bills.filter((b) => b.status !== 'cancelled' && !settledIds.has(b.id)).reduce((sum, b) => sum + creditDue(b), 0)
    return { report: summarise(bills), chart: salesBuckets(bills, start, end), back, stillDue }
  }, [start.getTime(), end.getTime()])

  if (!data) return null
  const { report, chart, back, stillDue } = data
  const udhaarIn = back.reduce((sum, p) => sum + p.amount, 0)
  const udhaarInCash = back.filter((p) => p.mode === 'cash').reduce((sum, p) => sum + p.amount, 0)
  // Which dates these figures cover, in the owner's language: "Thu, 10 Dec 2026" or "1 Dec – 10 Dec 2026"
  const locale = `${i18n.language}-IN`
  const oneDay = end.getTime() - start.getTime() <= DAY
  const last = new Date(end.getTime() - 1)
  const period = oneDay
    ? start.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : `${start.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} – ${last.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}`
  const empty = report.bills === 0 && report.cancelled === 0 && udhaarIn === 0

  const summaryText = [
    `${t('reports.title')}: ${period}`,
    `${t('reports.sales')}: ${formatRupees(report.total)} (${t('reports.billsCount', { count: report.bills })})`,
    ...(['cash', 'upi', 'card', 'credit'] as const).filter((m) => report.byMode[m]).map((m) => `${t(`pay.${m}`)}: ${formatRupees(report.byMode[m])}`),
    report.discount ? `${t('billing.discount')}: ${formatRupees(report.discount)}` : '',
    udhaarIn ? `${t('reports.udhaarIn')}: ${formatRupees(udhaarIn)}` : '',
    // The best sellers, so an owner checking from home sees what moved
    report.items.length
      ? `${t('reports.topItems')}: ${report.items.slice(0, 3).map((i) => `${i.name} ${i.sellBy === 'weight' ? gramsText(i.quantity) : `× ${i.quantity}`}`).join(', ')}`
      : '',
    report.cancelled ? t('reports.cancelledCount', { count: report.cancelled }) : '',
  ].filter(Boolean).join('\n')

  return (
    <div className="mx-auto max-w-3xl p-3">
      <h1 className="text-xl font-bold">{t('reports.title')}</h1>
      <p className="muted mb-3">{period}</p>

      {/* Phones: a tidy 2×2 grid (a sideways-scrolling row hid "Dates" past the edge); wider: one row */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex">
        {(['today', 'yesterday', 'month', 'custom'] as Range[]).map((r) => (
          <button key={r} className={`${range === r ? 'chip-on' : 'chip'} justify-center`} aria-pressed={range === r} onClick={() => setRange(r)}>{t(`reports.${r}`)}</button>
        ))}
      </div>
      {range === 'custom' && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div>
            <label className="label" htmlFor="report-from">{t('reports.from')}</label>
            <input id="report-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="report-to">{t('reports.to')}</label>
            <input id="report-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      )}

      {empty ? (
        // One clear message, not a page of ₹0.00 and an empty summary to send
        <div className="card p-8 text-center">
          <p className="text-lg font-semibold">{oneDay ? t('reports.noSales') : t('reports.noSalesRange')}</p>
        </div>
      ) : (
        <>
          <div className="card mb-3 p-4">
            <p className="muted text-sm">{t('reports.sales')}</p>
            <p className="text-3xl font-bold">{formatRupees(report.total)}</p>
            <p className="muted text-sm">
              {t('reports.billsCount', { count: report.bills })}
              {report.cancelled ? ` · ${t('reports.cancelledCount', { count: report.cancelled })}` : ''}
            </p>
          </div>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['cash', 'upi', 'card', 'credit'] as const).map((m) => (
              <div key={m} className="card p-3">
                <p className="muted text-sm">{t(`pay.${m}`)}</p>
                <p className="text-lg font-bold">{formatRupees(report.byMode[m])}</p>
                {/* Sales include udhaar, which isn't money yet: say which card is the cash to count */}
                {m === 'cash' && <p className="muted text-xs">{udhaarInCash ? t('reports.drawerWithUdhaar', { amount: formatRupees(report.byMode.cash + udhaarInCash) }) : t('reports.inDrawer')}</p>}
                {m === 'credit' && report.byMode.credit > 0 && (
                  <p className="muted text-xs">
                    {stillDue === report.byMode.credit ? t('reports.notPaidYet') : stillDue === 0 ? t('reports.allPaidBack') : t('reports.stillDue', { amount: formatRupees(stillDue) })}
                  </p>
                )}
              </div>
            ))}
          </div>
          {udhaarIn > 0 && (
            <div className="card mb-3 flex items-center justify-between p-3">
              <p className="muted text-sm">{t('reports.udhaarIn')}</p>
              <p className="font-bold">{formatRupees(udhaarIn)}</p>
            </div>
          )}
          {!oneDay && <SalesChart by={chart.by} buckets={chart.buckets} />}
          {(report.discount > 0 || report.tax > 0) && (
            <div className="mb-3 grid grid-cols-2 gap-2">
              <div className="card p-3"><p className="muted text-sm">{t('billing.discount')}</p><p className="font-bold">{formatRupees(report.discount)}</p></div>
              <div className="card p-3"><p className="muted text-sm">{t('billing.gst')}</p><p className="font-bold">{formatRupees(report.tax)}</p></div>
            </div>
          )}

          <button className="btn-secondary mb-4 w-full" onClick={() => void openLink(whatsappLink(summaryText))}><MessageCircle size={18} className="text-green-600" />{t('reports.share')}</button>

          {report.items.length > 0 && (
            <>
              <h2 className="mb-2 font-bold">{t('reports.itemWise')}</h2>
              <div className="card divide-y" style={{ borderColor: 'var(--border)' }}>
                {report.items.map((i) => (
                  <div key={i.key} className="flex justify-between gap-2 p-3">
                    <span className="flex-1">{i.name}</span>
                    <span className="muted">{i.sellBy === 'weight' ? gramsText(i.quantity) : `× ${i.quantity}`}</span>
                    <span className="w-24 text-right font-semibold">{formatRupees(i.amount)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
