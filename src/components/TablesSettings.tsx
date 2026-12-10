import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { DiningTable, Shop } from '../core/types'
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

  // Deleting is immediate, with Undo (as on the bill): the table comes back with its name and place
  const remove = (table: DiningTable) => run(async () => {
    await deleteTable(table.id)
    toast(
      (shown) => (
        <span className="flex items-center gap-3">
          {t('tables.deleted', { table: table.name })}
          <button className="btn-secondary min-h-11 px-4" onClick={() => { void db.diningTables.put(table); toast.dismiss(shown.id) }}>{t('common.undo')}</button>
        </span>
      ),
      { duration: 5000 },
    )
  })

  const toggle = (on: boolean) => run(async () => {
    if (!on && busy.size > 0) throw new Error(t('tables.cannotTurnOff'))
    await db.shop.update('shop', { tablesEnabled: on })
    if (on && (await db.diningTables.count()) === 0) await addTables(10, tableLabel)
  })

  return (
    <section id="tables" className="card space-y-3 p-4">
      <h2 className="text-lg font-bold">{t('tables.settingsTitle')}</h2>
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" className="h-6 w-6 shrink-0 accent-[#E85D26]" checked={!!shop.tablesEnabled} onChange={(e) => void toggle(e.target.checked)} />
        <span>{t('tables.serveAtTables')}<span className="muted block text-sm">{t('tables.serveHint')}</span></span>
      </label>
      {shop.tablesEnabled && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tables.map((x) => (
              <div key={x.id} className="flex items-center gap-1">
                <input className="input py-2" defaultValue={x.name} aria-label={t('tables.name')}
                  onBlur={(e) => { if (e.target.value.trim() !== x.name) void run(() => renameTable(x.id, e.target.value)) }} />
                <button className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-red-600 active:bg-red-50 disabled:opacity-30" disabled={busy.has(x.id)} onClick={() => void remove(x)}
                  aria-label={t('tables.delete', { table: x.name })}><Trash2 size={18} /></button>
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
