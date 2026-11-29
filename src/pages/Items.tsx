import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import Modal from '../components/Modal'
import { parseRupees } from '../core/money'
import type { Item, Portion, SellBy, Shop } from '../core/types'
import { db, newId } from '../db/db'
import { priceLabel } from '../core/format'

const GST_RATES = [0, 500, 1200, 1800, 2800, 4000]

export default function Items({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], [])
  const items = useLiveQuery(() => db.items.orderBy('sortOrder').toArray(), [], [])
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [newCategory, setNewCategory] = useState('')

  const addCategory = async () => {
    const name = newCategory.trim()
    if (!name) return
    await db.categories.add({ id: newId(), name, sortOrder: categories.length })
    setNewCategory('')
  }
  const renameCategory = async (id: string, name: string) => {
    if (name.trim()) await db.categories.update(id, { name: name.trim() })
  }
  const deleteCategory = async (id: string) => {
    if (items.some((i) => i.categoryId === id)) return toast.error(t('items.categoryNotEmpty'))
    await db.categories.delete(id)
  }

  return (
    <div className="mx-auto max-w-3xl p-3">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('nav.items')}</h1>
        <button className="btn-primary" onClick={() => setEditing('new')} disabled={!categories.length}><Plus size={18} />{t('items.add')}</button>
      </div>

      {categories.map((c) => (
        <section key={c.id} className="mb-4">
          <div className="mb-2 flex items-center gap-2">
            <input className="input flex-1 border-transparent bg-transparent px-1 font-bold" defaultValue={c.name} onBlur={(e) => renameCategory(c.id, e.target.value)} aria-label={t('items.categoryName')} />
            <button className="p-2 text-red-600" onClick={() => deleteCategory(c.id)} aria-label={t('common.delete')}><Trash2 size={18} /></button>
          </div>
          <div className="space-y-1.5">
            {items.filter((i) => i.categoryId === c.id).map((i) => (
              <button key={i.id} onClick={() => setEditing(i)} className={`card flex w-full items-center gap-2 p-3 text-left ${i.active ? '' : 'opacity-50'}`}>
                {i.favourite && <Star size={16} className="text-amber-500" fill="currentColor" />}
                <span className="flex-1 font-semibold">{i.name}</span>
                <span className="muted text-sm">{priceLabel(i)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <div className="mt-6 flex gap-2">
        <input className="input" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder={t('items.newCategory')} />
        <button className="btn-secondary" onClick={addCategory}><Plus size={18} />{t('items.addCategory')}</button>
      </div>

      {editing && <ItemForm item={editing === 'new' ? null : editing} shop={shop} categories={categories} count={items.length} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ItemForm({ item, shop, categories, count, onClose }: { item: Item | null; shop: Shop; categories: { id: string; name: string }[]; count: number; onClose: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(item?.name ?? '')
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? categories[0]?.id ?? '')
  const [sellBy, setSellBy] = useState<SellBy>(item?.sellBy ?? 'piece')
  const [price, setPrice] = useState(item && item.sellBy !== 'portion' ? String(item.price / 100) : '')
  const [portions, setPortions] = useState<{ id: string; label: string; price: string }[]>(
    item?.portions?.map((p) => ({ id: p.id, label: p.label, price: String(p.price / 100) })) ?? [{ id: newId(), label: 'Half', price: '' }, { id: newId(), label: 'Full', price: '' }],
  )
  const [gstRateBp, setGstRateBp] = useState(item?.gstRateBp ?? 500)
  const [favourite, setFavourite] = useState(item?.favourite ?? false)
  const [active, setActive] = useState(item?.active ?? true)

  const save = async () => {
    if (!name.trim()) return toast.error(t('items.needName'))
    let finalPrice = 0
    let finalPortions: Portion[] | undefined
    if (sellBy === 'portion') {
      finalPortions = portions.filter((p) => p.label.trim()).map((p) => ({ id: p.id, label: p.label.trim(), price: parseRupees(p.price) ?? -1 }))
      if (!finalPortions.length || finalPortions.some((p) => p.price <= 0)) return toast.error(t('items.needPrice'))
    } else {
      finalPrice = parseRupees(price) ?? 0
      if (finalPrice <= 0) return toast.error(t('items.needPrice'))
    }
    const record: Item = {
      id: item?.id ?? newId(), name: name.trim(), categoryId, sellBy, price: finalPrice, portions: finalPortions,
      gstRateBp, favourite, active, sortOrder: item?.sortOrder ?? count,
    }
    await db.items.put(record)
    toast.success(t('common.saved'))
    onClose()
  }

  return (
    <Modal title={item ? t('items.edit') : t('items.add')} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="label">{t('items.name')}</label>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>
        <div>
          <label className="label">{t('items.category')}</label>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <span className="label">{t('items.sellBy')}</span>
          <div className="grid grid-cols-3 gap-2">
            {(['piece', 'weight', 'portion'] as SellBy[]).map((s) => (
              <button key={s} className={sellBy === s ? 'btn-primary' : 'btn-secondary'} onClick={() => setSellBy(s)}>{t(`sellBy.${s}`)}</button>
            ))}
          </div>
        </div>
        {sellBy === 'portion' ? (
          <div className="space-y-2">
            {portions.map((p, i) => (
              <div key={p.id} className="flex gap-2">
                <input className="input" value={p.label} onChange={(e) => setPortions(portions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Half" />
                <input className="input w-32" inputMode="decimal" value={p.price} onChange={(e) => setPortions(portions.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="₹" />
                <button className="p-2 text-red-600" onClick={() => setPortions(portions.filter((_, j) => j !== i))}><Trash2 size={18} /></button>
              </div>
            ))}
            <button className="btn-secondary w-full" onClick={() => setPortions([...portions, { id: newId(), label: '', price: '' }])}><Plus size={16} />{t('items.addPortion')}</button>
          </div>
        ) : (
          <div>
            <label className="label">{sellBy === 'weight' ? t('items.pricePerKg') : t('items.price')}</label>
            <input className="input text-lg" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₹" />
          </div>
        )}
        {shop.gstMode === 'regular' && (
          <div>
            <label className="label">{t('items.gstRate')}</label>
            <select className="input" value={gstRateBp} onChange={(e) => setGstRateBp(Number(e.target.value))}>
              {GST_RATES.map((r) => <option key={r} value={r}>{r / 100}%</option>)}
            </select>
          </div>
        )}
        <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#E85D26]" checked={favourite} onChange={(e) => setFavourite(e.target.checked)} />{t('items.favourite')}</label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#E85D26]" checked={active} onChange={(e) => setActive(e.target.checked)} />{t('items.active')}</label>
        <button className="btn-primary w-full py-3" onClick={save}>{t('common.save')}</button>
      </div>
    </Modal>
  )
}
