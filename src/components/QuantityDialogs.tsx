import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gramsText } from '../core/format'
import { gramsForAmount, lineGross } from '../core/billing'
import { formatRupees, parseRupees } from '../core/money'
import { hasMouse } from '../core/pointer'
import type { Item, Portion } from '../core/types'
import Modal from './Modal'

/** Weighed items (sweets, cakes, namkeen): pick a weight, or "₹200 worth". */
export function WeightDialog({ item, initialGrams, onDone, onClose }: { item: Item; initialGrams?: number; onDone: (grams: number) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'weight' | 'amount'>('weight')
  const [grams, setGrams] = useState(initialGrams ? String(initialGrams) : '')
  const [amount, setAmount] = useState('')

  // "₹200 worth": rounded down, so the bill is never more than the customer asked for
  const g = mode === 'weight' ? Math.round(Number(grams) || 0) : gramsForAmount(parseRupees(amount) ?? 0, item.price)
  const priceOf = (grams: number) => lineGross({ sellBy: 'weight', unitPrice: item.price, quantity: grams })
  const add = () => { if (g > 0) onDone(g) }

  return (
    <Modal
      title={item.name}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold" aria-live="polite">{g > 0 ? `${gramsText(g)} = ${formatRupees(priceOf(g))}` : ''}</span>
          <button type="submit" form="weight-form" className="btn-primary px-8 py-3 text-lg" disabled={g <= 0}>{t('common.add')}</button>
        </div>
      }
    >
      {/* A form: Enter in either box adds */}
      <form id="weight-form" onSubmit={(e) => { e.preventDefault(); add() }}>
        <p className="muted mb-3">{formatRupees(item.price)} / kg</p>
        {/* The usual weights, each with its price (customers ask "how much for 250 g?") */}
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[100, 250, 500, 1000].map((p) => (
            <button key={p} type="button" className="btn-secondary flex-col gap-0 py-3" onClick={() => onDone(p)}>
              <span className="whitespace-nowrap text-lg">{gramsText(p)}</span>
              <span className="muted whitespace-nowrap text-sm font-medium">{formatRupees(priceOf(p))}</span>
            </button>
          ))}
        </div>
        <div className="mb-3 flex gap-2">
          <button type="button" className={mode === 'weight' ? 'chip-on' : 'chip'} aria-pressed={mode === 'weight'} onClick={() => setMode('weight')}>{t('weight.byWeight')}</button>
          <button type="button" className={mode === 'amount' ? 'chip-on' : 'chip'} aria-pressed={mode === 'amount'} onClick={() => setMode('amount')}>{t('weight.byAmount')}</button>
        </div>
        {/* The cursor goes in by itself only on PCs: on a phone the keyboard would hide the weights above */}
        {mode === 'weight' ? (
          <div className="flex items-center gap-2">
            <input className="input text-xl" inputMode="numeric" autoFocus={hasMouse()} value={grams} aria-label={t('weight.grams')}
              onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))} placeholder="350" />
            <span className="text-lg font-semibold">g</span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold">₹</span>
            <input className="input text-xl" inputMode="decimal" autoFocus={hasMouse()} value={amount} aria-label={t('weight.amount')}
              onChange={(e) => setAmount(e.target.value)} placeholder="200" />
          </div>
        )}
      </form>
    </Modal>
  )
}

/** Dhaba/restaurant dishes: Half or Full (or any portions the owner set). */
export function PortionDialog({ item, onDone, onClose }: { item: Item; onDone: (p: Portion) => void; onClose: () => void }) {
  return (
    <Modal title={item.name} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        {(item.portions ?? []).map((p) => (
          <button key={p.id} className="btn-secondary flex-col py-6 text-lg" onClick={() => onDone(p)}>
            <span>{p.label}</span><span className="text-brand">{formatRupees(p.price)}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
