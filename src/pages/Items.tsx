import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import Modal from '../components/Modal'
import { parseRupees } from '../core/money'
import type { Category, Item, Portion, SellBy, Shop } from '../core/types'
import { db, newId } from '../db/db'
import { priceLabel } from '../core/format'

const GST_RATES = [0, 500, 1200, 1800, 2800, 4000]

export default function Items({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], [])
  const items = useLiveQuery(() => db.items.orderBy('sortOrder').toArray(), [], [])
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [renaming, setRenaming] = useState<Category | null>(null)
  const [newCategory, setNewCategory] = useState('')

  const addCategory = async () => {
    const name = newCategory.trim()
    if (!name) return
    await db.categories.add({ id: newId(), name, sortOrder: categories.length })
    setNewCategory('')
  }

  return (
    <div className="mx-auto max-w-3xl p-3">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('nav.items')}</h1>
        <button className="btn-primary" onClick={() => setEditing('new')} disabled={!categories.length}><Plus size={18} />{t('items.add')}</button>
      </div>

      {categories.map((c) => (
        <section key={c.id} className="mb-4">
          {/* A heading that looks like one; renaming (and deleting an empty category) is a deliberate step */}
          <div className="mb-2 flex items-center gap-2 pl-1">
            <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{c.name}</h2>
            <button className="btn-secondary min-h-11 px-3 text-sm" onClick={() => setRenaming(c)}><Pencil size={16} />{t('items.rename')}</button>
          </div>
          <div className="space-y-1.5">
            {items.filter((i) => i.categoryId === c.id).map((i) => (
              <button key={i.id} onClick={() => setEditing(i)} className="card flex min-h-12 w-full items-center gap-2 p-3 text-left">
                {i.favourite && <Star size={16} className="shrink-0 text-amber-500" fill="currentColor" />}
                <span className="min-w-0 flex-1 font-semibold">{i.name}</span>
                {/* Said in words: fading the row alone made it unreadable and unexplained */}
                {!i.active && <span className="whitespace-nowrap rounded-full bg-gray-200 px-2 py-0.5 text-xs font-bold text-gray-800">{t('items.notForSale')}</span>}
                <span className="muted text-sm">{priceLabel(i)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <input className="input" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder={t('items.newCategory')} aria-label={t('items.newCategory')} />
        <button className="btn-secondary shrink-0" onClick={addCategory} disabled={!newCategory.trim()}><Plus size={18} />{t('items.addCategory')}</button>
      </div>

      {editing && <ItemForm item={editing === 'new' ? null : editing} shop={shop} categories={categories} count={items.length} onClose={() => setEditing(null)} />}
      {renaming && <CategoryDialog category={renaming} empty={!items.some((i) => i.categoryId === renaming.id)} onClose={() => setRenaming(null)} />}
    </div>
  )
}

/** Rename a category; an empty one can also be deleted here (not from a bin on every heading). */
function CategoryDialog({ category, empty, onClose }: { category: Category; empty: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(category.name)
  const [error, setError] = useState('')
  const save = async () => {
    if (!name.trim()) return setError(t('items.needCategoryName'))
    await db.categories.update(category.id, { name: name.trim() })
    toast.success(t('common.saved'))
    onClose()
  }
  const remove = async () => {
    await db.categories.delete(category.id)
    onClose()
  }
  return (
    <Modal title={t('items.renameCategory')} onClose={onClose} footer={<button className="btn-primary w-full py-3" onClick={save}>{t('common.save')}</button>}>
      <label className="label" htmlFor="category-name">{t('items.categoryName')}</label>
      <input id="category-name" className={`input ${error ? 'border-red-600' : ''}`} autoFocus value={name} maxLength={60}
        onChange={(e) => { setName(e.target.value); setError('') }} aria-invalid={!!error} aria-describedby={error ? 'category-name-error' : undefined} />
      {error && <p id="category-name-error" className="mt-1 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-6 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
        <button className="btn-secondary w-full text-red-700" disabled={!empty} onClick={remove}><Trash2 size={18} />{t('items.deleteCategory')}</button>
        {!empty && <p className="muted mt-1 text-sm">{t('items.categoryNotEmpty')}</p>}
      </div>
    </Modal>
  )
}

function ItemForm({ item, shop, categories, count, onClose }: { item: Item | null; shop: Shop; categories: Category[]; count: number; onClose: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(item?.name ?? '')
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? categories[0]?.id ?? '')
  const [sellBy, setSellBy] = useState<SellBy>(item?.sellBy ?? 'piece')
  const [price, setPrice] = useState(item && item.sellBy !== 'portion' ? String(item.price / 100) : '')
  const [portions, setPortions] = useState<{ id: string; label: string; price: string }[]>(
    item?.portions?.map((p) => ({ id: p.id, label: p.label, price: String(p.price / 100) })) ??
      [{ id: newId(), label: t('items.half'), price: '' }, { id: newId(), label: t('items.full'), price: '' }],
  )
  const [gstRateBp, setGstRateBp] = useState(item?.gstRateBp ?? 500)
  const [favourite, setFavourite] = useState(item?.favourite ?? false)
  const [active, setActive] = useState(item?.active ?? true)
  // Errors next to the field they are about (not a toast at the top of the screen)
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({})
  const nameRef = useRef<HTMLInputElement>(null)
  const priceRef = useRef<HTMLInputElement>(null)
  const portionsRef = useRef<HTMLDivElement>(null)

  const save = async () => {
    if (!name.trim()) {
      setErrors({ name: t('items.needName') })
      return nameRef.current?.focus()
    }
    let finalPrice = 0
    let finalPortions: Portion[] | undefined
    if (sellBy === 'portion') {
      finalPortions = portions.filter((p) => p.label.trim()).map((p) => ({ id: p.id, label: p.label.trim(), price: parseRupees(p.price) ?? -1 }))
      if (!finalPortions.length || finalPortions.some((p) => p.price <= 0)) {
        setErrors({ price: t('items.needPrice') })
        return portionsRef.current?.querySelector('input')?.focus()
      }
    } else {
      finalPrice = parseRupees(price) ?? 0
      if (finalPrice <= 0) {
        setErrors({ price: t('items.needPrice') })
        return priceRef.current?.focus()
      }
    }
    const record: Item = {
      id: item?.id ?? newId(), name: name.trim(), categoryId, sellBy, price: finalPrice, portions: finalPortions,
      gstRateBp, favourite, active, sortOrder: item?.sortOrder ?? count,
    }
    await db.items.put(record)
    toast.success(t('common.saved'))
    onClose()
  }

  const fieldError = (id: string, message?: string) => message && <p id={id} className="mt-1 text-sm font-semibold text-red-700">{message}</p>
  const setPortion = (i: number, change: Partial<{ label: string; price: string }>) => {
    setPortions(portions.map((x, j) => (j === i ? { ...x, ...change } : x)))
    setErrors({ ...errors, price: undefined })
  }

  return (
    <Modal title={item ? t('items.edit') : t('items.add')} onClose={onClose} footer={<button className="btn-primary w-full py-3" onClick={save}>{t('common.save')}</button>}>
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="item-name">{t('items.name')}</label>
          <input id="item-name" ref={nameRef} className={`input ${errors.name ? 'border-red-600' : ''}`} autoFocus value={name} maxLength={60}
            onChange={(e) => { setName(e.target.value); setErrors({ ...errors, name: undefined }) }}
            aria-invalid={!!errors.name} aria-describedby={errors.name ? 'item-name-error' : undefined} />
          {fieldError('item-name-error', errors.name)}
        </div>
        <div>
          <label className="label" htmlFor="item-category">{t('items.category')}</label>
          <select id="item-category" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <span className="label">{t('items.sellBy')}</span>
          <div className="grid grid-cols-3 gap-2">
            {(['piece', 'weight', 'portion'] as SellBy[]).map((s) => (
              <button key={s} className={sellBy === s ? 'btn-primary' : 'btn-secondary'} onClick={() => { setSellBy(s); setErrors({ ...errors, price: undefined }) }}>{t(`sellBy.${s}`)}</button>
            ))}
          </div>
        </div>
        {sellBy === 'portion' ? (
          <div className="space-y-2" ref={portionsRef}>
            {/* Column headings, so "90" reads as a price */}
            <div className="flex gap-2" aria-hidden>
              <span className="label mb-0 flex-1">{t('items.size')}</span>
              <span className="label mb-0 w-32">{t('items.price')}</span>
              <span className="w-12" />
            </div>
            {portions.map((p, i) => (
              <div key={p.id} className="flex gap-2">
                <input className="input" value={p.label} onChange={(e) => setPortion(i, { label: e.target.value })} placeholder={t('items.half')} aria-label={`${t('items.size')} ${i + 1}`} />
                <input className={`input w-32 ${errors.price ? 'border-red-600' : ''}`} inputMode="decimal" value={p.price} onChange={(e) => setPortion(i, { price: e.target.value })} placeholder="₹"
                  aria-label={`${t('items.price')} ${p.label || i + 1}`} aria-invalid={!!errors.price} aria-describedby={errors.price ? 'portion-error' : undefined} />
                <button className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-red-600 active:bg-red-50" onClick={() => setPortions(portions.filter((_, j) => j !== i))}
                  aria-label={t('items.removeSize', { size: p.label || i + 1 })}><Trash2 size={18} /></button>
              </div>
            ))}
            {fieldError('portion-error', errors.price)}
            <button className="btn-secondary w-full" onClick={() => setPortions([...portions, { id: newId(), label: '', price: '' }])}><Plus size={16} />{t('items.addPortion')}</button>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="item-price">{sellBy === 'weight' ? t('items.pricePerKg') : t('items.price')}</label>
            <input id="item-price" ref={priceRef} className={`input text-lg ${errors.price ? 'border-red-600' : ''}`} inputMode="decimal" value={price} placeholder="₹"
              onChange={(e) => { setPrice(e.target.value); setErrors({ ...errors, price: undefined }) }}
              aria-invalid={!!errors.price} aria-describedby={errors.price ? 'item-price-error' : undefined} />
            {fieldError('item-price-error', errors.price)}
          </div>
        )}
        {shop.gstMode === 'regular' && (
          <div>
            <label className="label" htmlFor="item-gst">{t('items.gstRate')}</label>
            <select id="item-gst" className="input" value={gstRateBp} onChange={(e) => setGstRateBp(Number(e.target.value))}>
              {GST_RATES.map((r) => <option key={r} value={r}>{r / 100}%</option>)}
            </select>
          </div>
        )}
        {/* Whole rows are the tap target, 48px tall */}
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 accent-[#E85D26]" checked={favourite} onChange={(e) => setFavourite(e.target.checked)} />{t('items.favourite')}</label>
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 accent-[#E85D26]" checked={active} onChange={(e) => setActive(e.target.checked)} />{t('items.active')}</label>
      </div>
    </Modal>
  )
}
