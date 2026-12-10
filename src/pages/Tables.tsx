import { useLiveQuery } from 'dexie-react-hooks'
import { ChefHat, Clock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { computeBill } from '../core/billing'
import { formatRupees } from '../core/money'
import { kitchenDelta } from '../core/order'
import type { Shop } from '../core/types'
import { db } from '../db/db'

/** A table open this long, or new items not sent to the kitchen for this long, stand out */
const LONG_STAY_MIN = 60
const KITCHEN_LATE_MIN = 10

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
      {/* Counter/parcel billing is the Counter tab in the navigation */}
      <h1 className="mb-3 text-xl font-bold">{t('tables.title')} <span className="muted text-base font-normal">· {t('tables.busyCount', { busy, total: tables.length })}</span></h1>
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
          // Kitchen orders not sent for a while. Lines carry no time of their own, so this
          // counts from the bill's last change: when the newest unsent item was added.
          const unsentFor = waiting > 0 ? Math.max(0, Math.round((now - Date.parse(order.updatedAt)) / 60_000)) : 0
          const kitchenLate = unsentFor >= KITCHEN_LATE_MIN
          const longStay = minutes >= LONG_STAY_MIN
          return (
            <Link key={x.id} to={`/tables/${x.id}`} className="flex min-h-[96px] flex-col gap-1 rounded-xl border border-brand bg-brand-soft p-3">
              <span className="truncate text-lg font-bold">{x.name}</span>
              {/* Its own line, so "5 new · 14 min" never pushes the name or spills out of the card.
                  Words, not only an icon: a touchscreen shows no tooltip */}
              {waiting > 0 && (
                <span className={`flex items-center gap-1 self-start rounded-full px-2.5 py-1 text-sm font-bold ${kitchenLate ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900'}`}>
                  <ChefHat size={14} className="shrink-0" />{t('tables.newCount', { count: waiting })}{kitchenLate ? ` · ${t('tables.minutes', { count: unsentFor })}` : ''}
                </span>
              )}
              <span className="mt-auto flex flex-wrap items-end justify-between gap-x-2">
                <span className="text-lg font-bold text-brand-dark">{formatRupees(total)}</span>
                <span className={`flex items-center gap-1 whitespace-nowrap text-sm ${longStay ? 'font-bold text-red-700' : 'font-medium'}`}>
                  {longStay && <Clock size={14} />}
                  {minutes < 60 ? t('tables.minutes', { count: minutes }) : t('tables.hours', { h: Math.floor(minutes / 60), m: minutes % 60 })}
                </span>
              </span>
            </Link>
          )
        })}
      </div>
      {tables.length === 0 && <p className="muted mt-10 text-center">{t('tables.noTables')}</p>}
    </div>
  )
}
