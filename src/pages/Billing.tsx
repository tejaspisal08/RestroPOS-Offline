import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ArrowRightLeft, ChefHat, Minus, Percent, Plus, Search, ShoppingBasket, Star, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import BillActions from '../components/BillActions'
import Modal from '../components/Modal'
import PayDialog from '../components/PayDialog'
import { PortionDialog, WeightDialog } from '../components/QuantityDialogs'
import { changeDue, computeBill, discountAmount, lineGross, type Discount } from '../core/billing'
import { gramsText, priceLabel } from '../core/format'
import { kotText } from '../core/kot'
import { formatRupees } from '../core/money'
import { kitchenDelta, type RemovedLine } from '../core/order'
import type { Bill, CartLine, DiningTable, Item, Shop } from '../core/types'
import { db } from '../db/db'
import { moveOrder, nextKotNumber, tableOrder } from '../db/tables'
import { loadPrinterSettings, printBill, printText } from '../platform'
import { goBack, useBackLayer } from '../platform/back'
import { hasMouse } from '../core/pointer'
import { useTicket, type TicketApi } from '../store/useTicket'

/** /tables/:tableId: the running bill of one table */
export function TableBilling({ shop }: { shop: Shop }) {
  const { tableId } = useParams()
  const table = useLiveQuery(() => (tableId ? db.diningTables.get(tableId) : undefined), [tableId], null)
  if (table === null) return null // loading
  if (!table) return <p className="muted p-6 text-center">Table not found</p>
  return <Billing shop={shop} table={table} />
}

export default function Billing({ shop, table }: { shop: Shop; table?: DiningTable }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], [])
  const items = useLiveQuery(() => db.items.orderBy('sortOrder').filter((i) => i.active).toArray(), [], [])
  const ticket = useTicket(table)
  const [filter, setFilter] = useState<'fav' | 'all' | string>('fav')
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  // Keyboard (Windows counters): "/" jumps to search, unless typing somewhere or a dialog is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]') || document.querySelector('[role=dialog]')) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [weighing, setWeighing] = useState<{ item: Item; line?: CartLine } | null>(null)
  const [portioning, setPortioning] = useState<Item | null>(null)
  const [paying, setPaying] = useState(false)
  const [paid, setPaid] = useState<Bill | null>(null)
  const [showCart, setShowCart] = useState(false)
  const [discounting, setDiscounting] = useState(false)
  const [moving, setMoving] = useState(false)
  const [sendingKot, setSendingKot] = useState(false)
  useBackLayer(showCart, () => setShowCart(false)) // phone bill sheet
  // After paying a table: back to the tables, without leaving the paid table in history
  const leaveTable = () => navigate('/', { replace: true })

  const hasFavourites = items.some((i) => i.favourite)
  const activeFilter = filter === 'fav' && !hasFavourites ? 'all' : filter
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) return items.filter((i) => i.name.toLowerCase().includes(q))
    if (activeFilter === 'fav') return items.filter((i) => i.favourite)
    if (activeFilter === 'all') return items
    return items.filter((i) => i.categoryId === activeFilter)
  }, [items, query, activeFilter])

  const { totals } = useMemo(() => computeBill(ticket.lines, shop, ticket.discount), [ticket.lines, ticket.discount, shop])
  const count = ticket.lines.length
  const pendingKitchen = table ? kitchenDelta(ticket).length : 0

  // Removing is immediate, with Undo: a confirmation would get tapped through by habit
  const undoToast = (message: string, undo: () => void) =>
    toast(
      (shown) => (
        <span className="flex items-center gap-3">
          {message}
          <button className="btn-secondary min-h-11 px-4" onClick={() => { undo(); toast.dismiss(shown.id) }}>{t('common.undo')}</button>
        </span>
      ),
      { duration: 5000 },
    )
  const removeLine = (line: CartLine, index: number) => {
    ticket.remove(line.key)
    undoToast(t('billing.removed', { name: line.name }), () => ticket.putBack([{ line, index }]))
  }
  const clearBill = () => {
    const removed: RemovedLine[] = ticket.lines.map((line, index) => ({ line, index }))
    const discount = ticket.discount
    ticket.clear()
    undoToast(t('billing.cleared'), () => ticket.putBack(removed, discount))
  }

  const tap = (item: Item) => {
    if (item.sellBy === 'weight') return setWeighing({ item })
    if (item.sellBy === 'portion') return setPortioning(item)
    ticket.add({ itemId: item.id, name: item.name, sellBy: 'piece', unitPrice: item.price, quantity: 1, gstRateBp: item.gstRateBp, hsn: item.hsn })
  }

  const sendKot = async () => {
    if (!table) return
    const lines = kitchenDelta(ticket)
    if (!lines.length) return toast(t('tables.nothingNew'))
    setSendingKot(true)
    try {
      const number = await nextKotNumber()
      await printText(kotText({ table: table.name, number, lines, at: new Date(), width: shop.paperWidth === 80 ? 48 : 32 }), shop)
      await tableOrder.markSent(table.id)
      toast.success(t('tables.kotSent', { number }))
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSendingKot(false)
    }
  }

  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {count === 0 && <p className="muted mt-10 text-center">{t('billing.empty')}</p>}
        {ticket.lines.map((l, index) => (
          // Two rows: the name gets the full width (Hindi/Marathi names are long), the
          // controls are 48px targets on their own row
          <div key={l.key} className="card p-2.5">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 font-semibold leading-snug">{l.name}{l.portionLabel ? ` (${l.portionLabel})` : ''}</p>
              <span className="font-semibold">{formatRupees(lineGross(l))}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <p className="muted min-w-0 flex-1 text-sm">
                {l.sellBy === 'weight' ? `${gramsText(l.quantity)} × ${formatRupees(l.unitPrice)}/kg` : t('billing.each', { price: formatRupees(l.unitPrice) })}
                {/* Short badge, not a sentence on every line: what the next KOT will send */}
                {table && (l.sent ?? 0) < l.quantity && (
                  <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-900">
                    {l.sellBy === 'weight' ? t('tables.new') : t('tables.newCount', { count: l.quantity - (l.sent ?? 0) })}
                  </span>
                )}
              </p>
              {l.sellBy === 'weight' ? (
                <button className="btn-secondary min-h-12 px-3" onClick={() => {
                  const item = items.find((i) => i.id === l.itemId)
                  if (item) setWeighing({ item, line: l })
                }}>{gramsText(l.quantity)}</button>
              ) : (
                <div className="flex items-center gap-1">
                  <button className="btn-secondary h-12 w-12 p-0" aria-label={t('billing.less', { name: l.name })}
                    onClick={() => (l.quantity > 1 ? ticket.setQuantity(l.key, l.quantity - 1) : removeLine(l, index))}><Minus size={18} /></button>
                  <span className="w-8 text-center text-lg font-bold">{l.quantity}</span>
                  <button className="btn-secondary h-12 w-12 p-0" aria-label={t('billing.more', { name: l.name })} onClick={() => ticket.setQuantity(l.key, l.quantity + 1)}><Plus size={18} /></button>
                </div>
              )}
              <button className="ml-1 flex h-12 w-12 items-center justify-center rounded-xl text-red-600 active:bg-red-50" aria-label={t('billing.remove', { name: l.name })} onClick={() => removeLine(l, index)}><Trash2 size={20} /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-1 border-t p-3" style={{ borderColor: 'var(--border)' }}>
        {totals.discount > 0 && <Row label={t('billing.discount')} value={`-${formatRupees(totals.discount)}`} />}
        {shop.gstMode === 'regular' && totals.cgst + totals.sgst > 0 && <Row label={t('billing.gst')} value={formatRupees(totals.cgst + totals.sgst)} />}
        {totals.roundOff !== 0 && <Row label={t('billing.roundOff')} value={formatRupees(totals.roundOff)} />}
        {table && (
          <div className="flex gap-2 pt-1">
            <button className="btn-secondary flex-1" disabled={!pendingKitchen || sendingKot} onClick={sendKot}>
              <ChefHat size={18} />{t('tables.kot')}{pendingKitchen ? ` (${pendingKitchen})` : ''}
            </button>
            <button className="btn-secondary" disabled={!count} onClick={() => setMoving(true)} title={t('tables.move')}><ArrowRightLeft size={18} />{t('tables.moveShort')}</button>
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <button className="btn-secondary px-3" disabled={!count} onClick={() => setDiscounting(true)} aria-label={t('billing.discount')}><Percent size={18} /></button>
          {!table && <button className="btn-secondary px-3" disabled={!count} onClick={clearBill} aria-label={t('billing.clear')}><Trash2 size={18} /></button>}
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
          {table && (
            <div className="flex items-center gap-2">
              <button className="btn-secondary px-3" onClick={() => goBack(navigate, location)} aria-label={t('tables.back')}><ArrowLeft size={18} /></button>
              <h1 className="flex-1 truncate text-xl font-bold">{table.name}</h1>
              {ticket.openedAt && <span className="muted text-sm">{t('tables.since', { time: new Date(ticket.openedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) })}</span>}
            </div>
          )}
          <div className="relative">
            <Search className="muted absolute left-3 top-3" size={20} />
            <input ref={searchRef} className="input pl-10" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('billing.search')}
              placeholder={hasMouse() ? t('billing.searchKeys') : t('billing.search')}
              onKeyDown={(e) => {
                // Enter adds the item when the search found exactly one; then ready for the next
                if (e.key === 'Enter' && query.trim() && visible.length === 1) {
                  tap(visible[0]!)
                  setQuery('')
                } else if (e.key === 'Escape' && query) {
                  e.stopPropagation()
                  setQuery('')
                }
              }} />
          </div>
          <div className="chip-row flex gap-2 overflow-x-auto pb-1 pr-6">
            {hasFavourites && <button className={activeFilter === 'fav' ? 'chip-on' : 'chip'} aria-pressed={activeFilter === 'fav'} onClick={() => setFilter('fav')}><Star size={14} className="-mt-0.5 mr-1 inline" />{t('billing.favourites')}</button>}
            <button className={activeFilter === 'all' ? 'chip-on' : 'chip'} aria-pressed={activeFilter === 'all'} onClick={() => setFilter('all')}>{t('billing.all')}</button>
            {categories.map((c) => (
              <button key={c.id} className={activeFilter === c.id ? 'chip-on' : 'chip'} aria-pressed={activeFilter === c.id} onClick={() => setFilter(c.id)}>{c.name}</button>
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
        {/* Phones: bill summary bar; at a table, KOT next to it (add items, send, done) */}
        <div className="m-3 mt-0 flex gap-2 lg:hidden">
          {table && (
            <button className="btn-secondary shrink-0 px-4" disabled={!pendingKitchen || sendingKot} onClick={sendKot}>
              <ChefHat size={18} />{t('tables.kot')}{pendingKitchen ? ` ${pendingKitchen}` : ''}
            </button>
          )}
          <button className="flex min-w-0 flex-1 items-center justify-between rounded-xl bg-brand px-4 py-3.5 text-white" onClick={() => setShowCart(true)} disabled={!count}>
            <span className="flex items-center gap-2 font-semibold"><ShoppingBasket size={20} />{t('billing.itemsCount', { count })}</span>
            <span className="text-lg font-bold">{formatRupees(totals.total)}</span>
          </button>
        </div>
      </section>

      <aside className="hidden w-[380px] shrink-0 border-l bg-[#fffaf6] lg:block" style={{ borderColor: 'var(--border)' }}>{cartPanel}</aside>

      {showCart && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[#fffaf6] lg:hidden" style={{ padding: 'env(safe-area-inset-top) 0 env(safe-area-inset-bottom)' }}>
          <div className="flex items-center justify-between border-b p-3" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-lg font-bold">{table ? table.name : t('billing.currentBill')}</h2>
            <button className="btn-secondary" onClick={() => setShowCart(false)}>{t('billing.addMore')}</button>
          </div>
          <div className="min-h-0 flex-1">{cartPanel}</div>
        </div>
      )}

      {weighing && (
        <WeightDialog item={weighing.item} initialGrams={weighing.line?.quantity} onClose={() => setWeighing(null)} onDone={(grams) => {
          if (weighing.line) ticket.setQuantity(weighing.line.key, grams)
          else ticket.add({ itemId: weighing.item.id, name: weighing.item.name, sellBy: 'weight', unitPrice: weighing.item.price, quantity: grams, gstRateBp: weighing.item.gstRateBp, hsn: weighing.item.hsn })
          setWeighing(null)
        }} />
      )}
      {portioning && (
        <PortionDialog item={portioning} onClose={() => setPortioning(null)} onDone={(p) => {
          ticket.add({ itemId: portioning.id, name: portioning.name, sellBy: 'portion', portionLabel: p.label, unitPrice: p.price, quantity: 1, gstRateBp: portioning.gstRateBp, hsn: portioning.hsn })
          setPortioning(null)
        }} />
      )}
      {discounting && <DiscountDialog ticket={ticket} shop={shop} onClose={() => setDiscounting(false)} />}
      {moving && table && <MoveDialog from={table} onClose={() => setMoving(false)} onMoved={(to) => {
        setMoving(false)
        navigate(`/tables/${to.id}`, { replace: true })
        // A mis-tap moves the bill to the wrong table: Undo moves it straight back
        undoToast(t('tables.moved', { from: table.name, to: to.name }), () => {
          void moveOrder(to.id, table.id).then(() => navigate(`/tables/${table.id}`, { replace: true })).catch((err: Error) => toast.error(err.message))
        })
      }} />}
      {paying && (
        <PayDialog shop={shop} cart={ticket.lines} discount={ticket.discount} total={totals.total} table={table} onClose={() => setPaying(false)}
          onPaid={(bill) => {
            if (!table) ticket.clear() // a table's running bill is closed by saveBill itself
            setPaying(false); setShowCart(false); setPaid(bill)
            if (loadPrinterSettings().autoPrint) printBill(bill, shop).catch((err: Error) => toast.error(err.message))
          }} />
      )}
      {paid && (
        <Modal title={`${t('billing.paid')} · ${paid.number}`} onClose={() => { setPaid(null); if (table) leaveTable() }}
          footer={
            <button className="btn-primary w-full py-3.5 text-lg" onClick={() => { setPaid(null); if (table) leaveTable() }}>
              {table ? t('tables.back') : t('billing.newBill')}
            </button>
          }>
          {/* The change to hand over, while the cashier counts it out (the pay dialog is gone by now) */}
          <PaidChange bill={paid} />
          <BillActions bill={paid} shop={shop} />
        </Modal>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="muted flex justify-between text-sm"><span>{label}</span><span>{value}</span></div>
}

function MoveDialog({ from, onClose, onMoved }: { from: DiningTable; onClose: () => void; onMoved: (to: DiningTable) => void }) {
  const { t } = useTranslation()
  const free = useLiveQuery(async () => {
    const busy = new Set(await db.openOrders.toCollection().primaryKeys())
    return (await db.diningTables.orderBy('sortOrder').toArray()).filter((x) => !busy.has(x.id))
  }, [], [])
  const move = async (to: DiningTable) => {
    try {
      await moveOrder(from.id, to.id)
      onMoved(to)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Modal title={t('tables.moveTo', { table: from.name })} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {free.map((x) => <button key={x.id} className="btn-secondary py-4" onClick={() => move(x)}>{x.name}</button>)}
      </div>
      {free.length === 0 && <p className="muted text-center">{t('tables.noFree')}</p>}
    </Modal>
  )
}

/** On the paid sheet: "Give back ₹80.00", when cash given was more than the cash due */
function PaidChange({ bill }: { bill: Bill }) {
  const { t } = useTranslation()
  const cash = bill.payments.find((p) => p.mode === 'cash')
  const change = cash && bill.cashTendered ? changeDue(cash.amount, bill.cashTendered) : null
  if (!change) return null
  return (
    <p className="mb-3 rounded-lg bg-green-50 p-3 text-center text-2xl font-bold text-green-800" role="status">
      {t('pay.change', { amount: formatRupees(change) })}
    </p>
  )
}

function DiscountDialog({ ticket, shop, onClose }: { ticket: TicketApi; shop: Shop; onClose: () => void }) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<'percent' | 'amount'>(ticket.discount?.kind ?? 'percent')
  const [value, setValue] = useState(() => {
    const d = ticket.discount
    if (!d) return ''
    return d.kind === 'percent' ? String(d.valueBp / 100) : String(d.value / 100)
  })
  const n = Number(value)
  const discount: Discount = !value || !(n > 0) ? null : kind === 'percent' ? { kind, valueBp: Math.round(Math.min(n, 100) * 100) } : { kind, value: Math.round(n * 100) }
  // What it does to this bill, before applying it
  const before = computeBill(ticket.lines, shop, null).totals // without any discount
  const after = computeBill(ticket.lines, shop, discount).totals
  const off = discountAmount(discount, before.gross)
  const apply = () => {
    ticket.setDiscount(discount)
    onClose()
  }
  return (
    <Modal title={t('billing.discount')} onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1" onClick={() => { ticket.setDiscount(null); onClose() }}>{t('billing.noDiscount')}</button>
          <button type="submit" form="discount-form" className="btn-primary flex-1">{t('common.apply')}</button>
        </div>
      }>
      {/* A form: Enter applies */}
      <form id="discount-form" onSubmit={(e) => { e.preventDefault(); apply() }}>
        <div className="mb-3 flex gap-2">
          <button type="button" className={kind === 'percent' ? 'chip-on' : 'chip'} aria-pressed={kind === 'percent'} onClick={() => setKind('percent')}>%</button>
          <button type="button" className={kind === 'amount' ? 'chip-on' : 'chip'} aria-pressed={kind === 'amount'} onClick={() => setKind('amount')}>₹</button>
        </div>
        {kind === 'percent' && (
          <div className="mb-3 grid grid-cols-4 gap-2">
            {[5, 10, 15, 20].map((p) => (
              <button key={p} type="button" className={Number(value) === p ? 'btn-primary' : 'btn-secondary'} onClick={() => setValue(String(p))}>{p}%</button>
            ))}
          </div>
        )}
        <input className="input text-xl" inputMode="decimal" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
          aria-label={kind === 'percent' ? t('billing.discountPercent') : t('billing.discountAmount')} placeholder={kind === 'percent' ? '10' : '50'} />
        {off > 0 && (
          <p className="mt-3 text-lg" aria-live="polite">
            {t('billing.discountOff', { amount: formatRupees(off) })} · <span className="font-bold">{t('billing.newTotal', { amount: formatRupees(after.total) })}</span>
          </p>
        )}
      </form>
    </Modal>
  )
}
