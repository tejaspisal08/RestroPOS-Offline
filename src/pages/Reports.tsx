import { useLiveQuery } from 'dexie-react-hooks'
import { MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dayInput, dayStart, gramsText, nextDay } from '../core/format'
import { formatRupees } from '../core/money'
import { billsBetween } from '../db/bills'
import { summarise } from '../db/report'
import { openLink } from '../platform'
import { whatsappLink } from '../print/output'

type Range = 'today' | 'yesterday' | 'month' | 'custom'

function rangeDates(range: Range, from: string, to: string): [Date, Date] {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'today') return [today, nextDay(today)]
  if (range === 'yesterday') return [new Date(today.getTime() - 86_400_000), today]
  if (range === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), nextDay(today)]
  return [dayStart(from), nextDay(dayStart(to))]
}

export default function Reports() {
  const { t } = useTranslation()
  const [range, setRange] = useState<Range>('today')
  const [from, setFrom] = useState(dayInput(new Date()))
  const [to, setTo] = useState(dayInput(new Date()))
  const [start, end] = rangeDates(range, from, to)
  const report = useLiveQuery(async () => summarise(await billsBetween(start, end)), [start.getTime(), end.getTime()])

  if (!report) return null
  const summaryText = [
    `${t('reports.title')}: ${start.toLocaleDateString('en-IN')}${end.getTime() - start.getTime() > 86_400_000 ? ` – ${new Date(end.getTime() - 1).toLocaleDateString('en-IN')}` : ''}`,
    `${t('reports.sales')}: ${formatRupees(report.total)} (${report.bills} ${t('reports.bills')})`,
    ...(['cash', 'upi', 'card', 'credit'] as const).filter((m) => report.byMode[m]).map((m) => `${t(`pay.${m}`)}: ${formatRupees(report.byMode[m])}`),
    report.discount ? `${t('billing.discount')}: ${formatRupees(report.discount)}` : '',
    report.cancelled ? `${t('reports.cancelled')}: ${report.cancelled}` : '',
  ].filter(Boolean).join('\n')

  return (
    <div className="mx-auto max-w-3xl p-3">
      <div className="mb-3 flex flex-wrap gap-2">
        {(['today', 'yesterday', 'month', 'custom'] as Range[]).map((r) => (
          <button key={r} className={range === r ? 'chip-on' : 'chip'} onClick={() => setRange(r)}>{t(`reports.${r}`)}</button>
        ))}
      </div>
      {range === 'custom' && (
        <div className="mb-3 flex gap-2">
          <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}

      <div className="card mb-3 p-4">
        <p className="muted text-sm">{t('reports.sales')}</p>
        <p className="text-3xl font-bold">{formatRupees(report.total)}</p>
        <p className="muted text-sm">{report.bills} {t('reports.bills')}{report.cancelled ? ` · ${report.cancelled} ${t('reports.cancelled')}` : ''}</p>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(['cash', 'upi', 'card', 'credit'] as const).map((m) => (
          <div key={m} className="card p-3">
            <p className="muted text-sm">{t(`pay.${m}`)}</p>
            <p className="text-lg font-bold">{formatRupees(report.byMode[m])}</p>
          </div>
        ))}
      </div>
      {(report.discount > 0 || report.tax > 0) && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="card p-3"><p className="muted text-sm">{t('billing.discount')}</p><p className="font-bold">{formatRupees(report.discount)}</p></div>
          <div className="card p-3"><p className="muted text-sm">{t('billing.gst')}</p><p className="font-bold">{formatRupees(report.tax)}</p></div>
        </div>
      )}

      <button className="btn-secondary mb-4 w-full" onClick={() => void openLink(whatsappLink(summaryText))}><MessageCircle size={18} className="text-green-600" />{t('reports.share')}</button>

      <h2 className="mb-2 font-bold">{t('reports.itemWise')}</h2>
      <div className="card divide-y" style={{ borderColor: 'var(--border)' }}>
        {report.items.map((i) => (
          <div key={i.name} className="flex justify-between gap-2 p-3">
            <span className="flex-1">{i.name}</span>
            <span className="muted">{i.sellBy === 'weight' ? gramsText(i.quantity) : `× ${i.quantity}`}</span>
            <span className="w-24 text-right font-semibold">{formatRupees(i.amount)}</span>
          </div>
        ))}
        {report.items.length === 0 && <p className="muted p-4 text-center">{t('bills.none')}</p>}
      </div>
    </div>
  )
}
