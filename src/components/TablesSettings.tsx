import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { Shop } from '../core/types'
import { db } from '../db/db'
import { addTables, deleteTable, renameTable } from '../db/tables'

export default function TablesSettings({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const tableLabel = (n: number) => t('tables.defaultName', { n })
  const tables = useLiveQuery(() => db.diningTables.orderBy('sortOrder').toArray(), [], [])
  const busy = useLiveQuery(async () => new Set(await db.openOrders.toCollection().primaryKeys()), [], new Set<string>())

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const toggle = (on: boolean) => run(async () => {
    if (!on && busy.size > 0) throw new Error(t('tables.cannotTurnOff'))
    await db.shop.update('shop', { tablesEnabled: on })
    if (on && (await db.diningTables.count()) === 0) await addTables(10, tableLabel)
  })

  return (
    <section className="card space-y-3 p-4">
      <h2 className="text-lg font-bold">{t('tables.settingsTitle')}</h2>
      <label className="flex items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-[#E85D26]" checked={!!shop.tablesEnabled} onChange={(e) => void toggle(e.target.checked)} />
        <span>{t('tables.serveAtTables')}<span className="muted block text-sm">{t('tables.serveHint')}</span></span>
      </label>
      {shop.tablesEnabled && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tables.map((x) => (
              <div key={x.id} className="flex items-center gap-1">
                <input className="input py-2" defaultValue={x.name} aria-label={t('tables.name')}
                  onBlur={(e) => { if (e.target.value.trim() !== x.name) void run(() => renameTable(x.id, e.target.value)) }} />
                <button className="p-1.5 text-red-600 disabled:opacity-30" disabled={busy.has(x.id)} onClick={() => void run(() => deleteTable(x.id))} aria-label={t('common.delete')}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="btn-secondary flex-1" onClick={() => void run(() => addTables(1, tableLabel))}><Plus size={16} />{t('tables.addOne')}</button>
            <button className="btn-secondary flex-1" onClick={() => void run(() => addTables(5, tableLabel))}><Plus size={16} />{t('tables.addFive')}</button>
          </div>
        </>
      )}
    </section>
  )
}
