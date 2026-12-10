// Sales per day (or per month for long ranges) as columns. Drawn with plain elements: no
// chart library, nothing loaded from the network. One series, so no legend; every value
// is reachable without hovering (tap/focus shows it, and "Show as table" lists them all).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatRupees, type Paise } from '../core/money'
import type { SalesBucket } from '../db/report'

/** A round axis top: 1, 2, 2.5 or 5 × 10ⁿ rupees, at or above the highest bar */
function niceMax(rupees: number): number {
  if (rupees <= 0) return 100
  const step = 10 ** Math.floor(Math.log10(rupees))
  return ([1, 2, 2.5, 5, 10].map((m) => m * step).find((v) => v >= rupees) ?? 10 * step)
}

/** Axis labels: in full below ₹10,000, then K, and L (lakh) from ₹1,00,000 */
function axisLabel(rupees: number): string {
  if (rupees >= 100_000) return `₹${+(rupees / 100_000).toFixed(1)}L`
  if (rupees >= 10_000) return `₹${+(rupees / 1000).toFixed(1)}K`
  return `₹${rupees.toLocaleString('en-IN')}`
}

export default function SalesChart({ by, buckets }: { by: 'day' | 'month'; buckets: SalesBucket[] }) {
  const { t, i18n } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const locale = `${i18n.language}-IN`
  const top = niceMax(Math.max(...buckets.map((b) => b.total)) / 100)
  const long = (b: SalesBucket) =>
    by === 'day'
      ? b.start.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })
      : b.start.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const short = (b: SalesBucket) =>
    by === 'day' ? String(b.start.getDate()) : b.start.toLocaleDateString(locale, { month: 'short' })
  // A few x labels, never one per bar: the first, the last, and evenly between
  const every = Math.max(1, Math.ceil(buckets.length / 6))
  const labelled = (k: number) => k === 0 || k === buckets.length - 1 || (k % every === 0 && buckets.length - 1 - k >= every)
  const describe = (b: SalesBucket) => `${long(b)}: ${formatRupees(b.total as Paise)}, ${t('reports.billsCount', { count: b.bills })}`
  const shown = active === null ? null : buckets[active]

  return (
    <section className="card mb-3 p-4">
      <h2 className="font-bold">{by === 'day' ? t('reports.perDay') : t('reports.perMonth')}</h2>
      <div className="relative mt-3 flex h-44">
        {/* y axis: recessive, three round values */}
        <div className="muted relative w-12 shrink-0 text-xs" aria-hidden>
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="absolute right-2 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>{axisLabel(top * f)}</span>
          ))}
        </div>
        <div className="relative flex-1">
          {[1, 0.5, 0].map((f) => (
            <div key={f} className="absolute inset-x-0 border-t" style={{ top: `${(1 - f) * 100}%`, borderColor: f === 0 ? '#bfb3a8' : 'var(--border)' }} aria-hidden />
          ))}
          {/* Columns: each slot (full height, wider than the bar) is the tap / hover / focus target */}
          <div className="absolute inset-0 flex items-end gap-[2px]" onPointerLeave={() => setActive(null)}>
            {buckets.map((b, k) => (
              <button key={b.key} type="button" className="group flex h-full min-w-0 flex-1 items-end justify-center outline-none"
                aria-label={describe(b)} onPointerEnter={() => setActive(k)} onFocus={() => setActive(k)} onBlur={() => setActive(null)} onClick={() => setActive(k)}>
                <span className={`block w-full max-w-6 rounded-t ${active === k ? 'bg-brand-dark' : 'bg-brand'} group-focus-visible:ring-2 group-focus-visible:ring-brand-dark group-focus-visible:ring-offset-2`}
                  style={{ height: `${(b.total / 100 / top) * 100}%` }} />
              </button>
            ))}
          </div>
          {shown && (
            <div role="status" className="pointer-events-none absolute -top-2 z-10 whitespace-nowrap rounded-lg border bg-white px-3 py-2 text-sm shadow-lg"
              style={{
                borderColor: 'var(--border)',
                // Keep the tooltip inside the card near either edge
                left: `${((active! + 0.5) / buckets.length) * 100}%`,
                transform: `translate(${active! < buckets.length * 0.2 ? '-15%' : active! > buckets.length * 0.8 ? '-85%' : '-50%'}, -100%)`,
              }}>
              <p className="font-semibold">{long(shown)}</p>
              <p>{formatRupees(shown.total as Paise)} · {t('reports.billsCount', { count: shown.bills })}</p>
            </div>
          )}
        </div>
      </div>
      <div className="muted ml-12 mt-1 flex gap-[2px] text-xs" aria-hidden>
        {buckets.map((b, k) => (
          <span key={b.key} className="relative min-w-0 flex-1 text-center">
            {labelled(k) && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{short(b)}</span>}
          </span>
        ))}
      </div>
      <details className="mt-6">
        <summary className="cursor-pointer select-none py-2 font-semibold">{t('reports.showTable')}</summary>
        <table className="mt-2 w-full text-sm">
          <thead className="muted text-left">
            <tr><th className="py-1 font-semibold">{by === 'day' ? t('reports.colDay') : t('reports.colMonth')}</th><th className="py-1 text-right font-semibold">{t('reports.sales')}</th><th className="py-1 text-right font-semibold">{t('reports.colBills')}</th></tr>
          </thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.key} className="border-t" style={{ borderColor: 'var(--border)' }}>
                <td className="py-1.5">{long(b)}</td><td className="py-1.5 text-right">{formatRupees(b.total as Paise)}</td><td className="py-1.5 text-right">{b.bills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}
