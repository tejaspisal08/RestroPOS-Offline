import { useLiveQuery } from 'dexie-react-hooks'
import { ChefHat, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { computeBill } from '../core/billing'
import { formatRupees } from '../core/money'
import { kitchenDelta } from '../core/order'
import type { Shop } from '../core/types'
import { db } from '../db/db'

/** Home screen for dhabas/restaurants: every table, free or with its running bill. */
export default function Tables({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const tables = useLiveQuery(() => db.diningTables.orderBy('sortOrder').toArray(), [], [])
  const orders = useLiveQuery(async () => new Map((await db.openOrders.toArray()).map((o) => [o.tableId, o])), [], new Map())
  // Re-render every minute so "open for" stays current
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  const busy = tables.filter((x) => orders.has(x.id)).length

  return (
    <div className="p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t('tables.title')} <span className="muted text-base font-normal">· {t('tables.busyCount', { busy, total: tables.length })}</span></h1>
        <Link to="/counter" className="btn-secondary"><ShoppingBag size={18} />{t('tables.parcel')}</Link>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {tables.map((x) => {
          const order = orders.get(x.id)
          if (!order) {
            return (
              <Link key={x.id} to={`/tables/${x.id}`} className="card flex min-h-[96px] flex-col justify-between p-3">
                <span className="text-lg font-bold">{x.name}</span>
                <span className="muted text-sm">{t('tables.free')}</span>
              </Link>
            )
          }
          const total = computeBill(order.lines, shop, order.discount).totals.total
          const minutes = Math.max(0, Math.round((now - Date.parse(order.openedAt)) / 60_000))
          const waiting = kitchenDelta(order).length
          return (
            <Link key={x.id} to={`/tables/${x.id}`} className="flex min-h-[96px] flex-col justify-between rounded-xl border border-brand bg-brand-soft p-3">
              <span className="flex items-center justify-between">
                <span className="text-lg font-bold">{x.name}</span>
                {waiting > 0 && <span className="flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white" title={t('tables.notSent')}><ChefHat size={12} />{waiting}</span>}
              </span>
              <span className="flex items-end justify-between">
                <span className="text-lg font-bold text-brand-dark">{formatRupees(total, { decimals: total % 100 !== 0 })}</span>
                <span className="muted text-xs">{minutes < 60 ? t('tables.minutes', { count: minutes }) : t('tables.hours', { h: Math.floor(minutes / 60), m: minutes % 60 })}</span>
              </span>
            </Link>
          )
        })}
      </div>
      {tables.length === 0 && <p className="muted mt-10 text-center">{t('tables.noTables')}</p>}
    </div>
  )
}
