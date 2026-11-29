import { useLiveQuery } from 'dexie-react-hooks'
import { Minus, Percent, Plus, Search, ShoppingBasket, Star, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import BillActions from '../components/BillActions'
import Modal from '../components/Modal'
import PayDialog from '../components/PayDialog'
import { PortionDialog, WeightDialog } from '../components/QuantityDialogs'
import { gramsText } from '../core/format'
import { computeBill, lineGross } from '../core/billing'
import { priceLabel } from '../core/format'
import { formatRupees } from '../core/money'
import type { Bill, CartLine, Item, Shop } from '../core/types'
import { db } from '../db/db'
import { loadPrinterSettings, printBill } from '../platform'
import { useCart } from '../store/cart'

export default function Billing({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], [])
  const items = useLiveQuery(() => db.items.orderBy('sortOrder').filter((i) => i.active).toArray(), [], [])
  const cart = useCart()
  const [filter, setFilter] = useState<'fav' | 'all' | string>('fav')
  const [query, setQuery] = useState('')
  const [weighing, setWeighing] = useState<{ item: Item; line?: CartLine } | null>(null)
  const [portioning, setPortioning] = useState<Item | null>(null)
  const [paying, setPaying] = useState(false)
  const [paid, setPaid] = useState<Bill | null>(null)
  const [showCart, setShowCart] = useState(false)
  const [discounting, setDiscounting] = useState(false)

  const hasFavourites = items.some((i) => i.favourite)
  const activeFilter = filter === 'fav' && !hasFavourites ? 'all' : filter
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) return items.filter((i) => i.name.toLowerCase().includes(q))
    if (activeFilter === 'fav') return items.filter((i) => i.favourite)
    if (activeFilter === 'all') return items
    return items.filter((i) => i.categoryId === activeFilter)
  }, [items, query, activeFilter])

  const { totals } = useMemo(() => computeBill(cart.lines, shop, cart.discount), [cart.lines, cart.discount, shop])
  const count = cart.lines.length

  const tap = (item: Item) => {
    if (item.sellBy === 'weight') return setWeighing({ item })
    if (item.sellBy === 'portion') return setPortioning(item)
    cart.add({ itemId: item.id, name: item.name, sellBy: 'piece', unitPrice: item.price, quantity: 1, gstRateBp: item.gstRateBp, hsn: item.hsn })
  }

  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {count === 0 && <p className="muted mt-10 text-center">{t('billing.empty')}</p>}
        {cart.lines.map((l) => (
          <div key={l.key} className="card flex items-center gap-2 p-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{l.name}{l.portionLabel ? ` (${l.portionLabel})` : ''}</p>
              <p className="muted text-sm">{l.sellBy === 'weight' ? `${gramsText(l.quantity)} × ${formatRupees(l.unitPrice)}/kg` : `${formatRupees(l.unitPrice)} each`}</p>
            </div>
            {l.sellBy === 'weight' ? (
              <button className="btn-secondary px-3 py-1.5" onClick={() => {
                const item = items.find((i) => i.id === l.itemId)
                if (item) setWeighing({ item, line: l })
              }}>{gramsText(l.quantity)}</button>
            ) : (
              <div className="flex items-center gap-1">
                <button className="btn-secondary p-2" aria-label="less" onClick={() => cart.setQuantity(l.key, l.quantity - 1)}><Minus size={16} /></button>
                <span className="w-7 text-center text-lg font-bold">{l.quantity}</span>
                <button className="btn-secondary p-2" aria-label="more" onClick={() => cart.setQuantity(l.key, l.quantity + 1)}><Plus size={16} /></button>
              </div>
            )}
            <span className="w-20 text-right font-semibold">{formatRupees(lineGross(l))}</span>
            <button className="p-1 text-red-600" aria-label="remove" onClick={() => cart.remove(l.key)}><Trash2 size={18} /></button>
          </div>
        ))}
      </div>
      <div className="space-y-1 border-t p-3" style={{ borderColor: 'var(--border)' }}>
        {totals.discount > 0 && <Row label={t('billing.discount')} value={`-${formatRupees(totals.discount)}`} />}
        {shop.gstMode === 'regular' && totals.cgst + totals.sgst > 0 && <Row label={t('billing.gst')} value={formatRupees(totals.cgst + totals.sgst)} />}
        {totals.roundOff !== 0 && <Row label={t('billing.roundOff')} value={formatRupees(totals.roundOff)} />}
        <div className="flex gap-2 pt-1">
          <button className="btn-secondary px-3" disabled={!count} onClick={() => setDiscounting(true)} aria-label={t('billing.discount')}><Percent size={18} /></button>
          <button className="btn-secondary px-3" disabled={!count} onClick={() => cart.clear()} aria-label={t('billing.clear')}><Trash2 size={18} /></button>
          <button className="btn-primary flex-1 py-3.5 text-lg" disabled={!count} onClick={() => setPaying(true)}>
            {t('billing.pay')} {formatRupees(totals.total)}
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex h-full">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-2 p-3 pb-2">
          <div className="relative">
            <Search className="muted absolute left-3 top-3" size={20} />
            <input className="input pl-10" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('billing.search')} />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {hasFavourites && <button className={activeFilter === 'fav' ? 'chip-on' : 'chip'} onClick={() => setFilter('fav')}><Star size={14} className="-mt-0.5 mr-1 inline" />{t('billing.favourites')}</button>}
            <button className={activeFilter === 'all' ? 'chip-on' : 'chip'} onClick={() => setFilter('all')}>{t('billing.all')}</button>
            {categories.map((c) => (
              <button key={c.id} className={activeFilter === c.id ? 'chip-on' : 'chip'} onClick={() => setFilter(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto p-3 pt-1 sm:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => (
            <button key={item.id} onClick={() => tap(item)} className="card flex min-h-[84px] flex-col items-start justify-between p-3 text-left active:bg-brand-soft">
              <span className="font-semibold leading-tight">{item.name}</span>
              <span className="mt-1 text-sm font-semibold text-brand">{priceLabel(item)}</span>
            </button>
          ))}
          {visible.length === 0 && <p className="muted col-span-full mt-8 text-center">{t('billing.noItems')}</p>}
        </div>
        {/* Phones: bill summary bar */}
        <button className="m-3 mt-0 flex items-center justify-between rounded-xl bg-brand px-4 py-3.5 text-white lg:hidden" onClick={() => setShowCart(true)} disabled={!count}>
          <span className="flex items-center gap-2 font-semibold"><ShoppingBasket size={20} />{t('billing.itemsCount', { count })}</span>
          <span className="text-lg font-bold">{formatRupees(totals.total)}</span>
        </button>
      </section>

      <aside className="hidden w-[380px] shrink-0 border-l bg-[#fffaf6] lg:block" style={{ borderColor: 'var(--border)' }}>{cartPanel}</aside>

      {showCart && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[#fffaf6] lg:hidden">
          <div className="flex items-center justify-between border-b p-3" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-lg font-bold">{t('billing.currentBill')}</h2>
            <button className="btn-secondary" onClick={() => setShowCart(false)}>{t('billing.addMore')}</button>
          </div>
          <div className="min-h-0 flex-1">{cartPanel}</div>
        </div>
      )}

      {weighing && (
        <WeightDialog item={weighing.item} initialGrams={weighing.line?.quantity} onClose={() => setWeighing(null)} onDone={(grams) => {
          if (weighing.line) cart.setQuantity(weighing.line.key, grams)
          else cart.add({ itemId: weighing.item.id, name: weighing.item.name, sellBy: 'weight', unitPrice: weighing.item.price, quantity: grams, gstRateBp: weighing.item.gstRateBp, hsn: weighing.item.hsn })
          setWeighing(null)
        }} />
      )}
      {portioning && (
        <PortionDialog item={portioning} onClose={() => setPortioning(null)} onDone={(p) => {
          cart.add({ itemId: portioning.id, name: portioning.name, sellBy: 'portion', portionLabel: p.label, unitPrice: p.price, quantity: 1, gstRateBp: portioning.gstRateBp, hsn: portioning.hsn })
          setPortioning(null)
        }} />
      )}
      {discounting && <DiscountDialog onClose={() => setDiscounting(false)} />}
      {paying && (
        <PayDialog shop={shop} cart={cart.lines} discount={cart.discount} total={totals.total} onClose={() => setPaying(false)}
          onPaid={(bill) => {
            cart.clear(); setPaying(false); setShowCart(false); setPaid(bill)
            if (loadPrinterSettings().autoPrint) printBill(bill, shop).catch((err: Error) => toast.error(err.message))
          }} />
      )}
      {paid && (
        <Modal title={`${t('billing.paid')} · ${paid.number}`} onClose={() => setPaid(null)}>
          <BillActions bill={paid} shop={shop} />
          <button className="btn-primary mt-3 w-full py-3.5 text-lg" onClick={() => setPaid(null)}>{t('billing.newBill')}</button>
        </Modal>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="muted flex justify-between text-sm"><span>{label}</span><span>{value}</span></div>
}

function DiscountDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const cart = useCart()
  const [kind, setKind] = useState<'percent' | 'amount'>(cart.discount?.kind ?? 'percent')
  const [value, setValue] = useState(() => {
    const d = cart.discount
    if (!d) return ''
    return d.kind === 'percent' ? String(d.valueBp / 100) : String(d.value / 100)
  })
  const apply = () => {
    const n = Number(value)
    if (!value || !(n > 0)) cart.setDiscount(null)
    else cart.setDiscount(kind === 'percent' ? { kind, valueBp: Math.round(Math.min(n, 100) * 100) } : { kind, value: Math.round(n * 100) })
    onClose()
  }
  return (
    <Modal title={t('billing.discount')} onClose={onClose}>
      <div className="mb-3 flex gap-2">
        <button className={kind === 'percent' ? 'chip-on' : 'chip'} onClick={() => setKind('percent')}>%</button>
        <button className={kind === 'amount' ? 'chip-on' : 'chip'} onClick={() => setKind('amount')}>₹</button>
      </div>
      <input className="input text-xl" inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === 'percent' ? '10' : '50'} />
      <div className="mt-4 flex gap-2">
        <button className="btn-secondary flex-1" onClick={() => { cart.setDiscount(null); onClose() }}>{t('billing.noDiscount')}</button>
        <button className="btn-primary flex-1" onClick={apply}>{t('common.apply')}</button>
      </div>
    </Modal>
  )
}
