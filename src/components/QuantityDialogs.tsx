import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gramsText } from '../core/format'
import { divRoundHalfEven, formatRupees, parseRupees } from '../core/money'
import type { Item, Portion } from '../core/types'
import Modal from './Modal'

/** Weighed items (sweets, cakes, namkeen): pick a weight, or "₹200 worth". */
export function WeightDialog({ item, initialGrams, onDone, onClose }: { item: Item; initialGrams?: number; onDone: (grams: number) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'weight' | 'amount'>('weight')
  const [grams, setGrams] = useState(initialGrams ? String(initialGrams) : '')
  const [amount, setAmount] = useState('')

  const fromAmount = (() => {
    const p = parseRupees(amount)
    return p && item.price > 0 ? divRoundHalfEven(p * 1000, item.price) : 0
  })()
  const g = mode === 'weight' ? Math.round(Number(grams) || 0) : fromAmount
  const price = g > 0 ? divRoundHalfEven(item.price * g, 1000) : 0

  return (
    <Modal title={item.name} onClose={onClose}>
      <p className="muted mb-3">{formatRupees(item.price)} / kg</p>
      <div className="mb-3 grid grid-cols-4 gap-2">
        {[100, 250, 500, 1000].map((p) => (
          <button key={p} className="btn-secondary py-4 text-lg" onClick={() => onDone(p)}>{gramsText(p)}</button>
        ))}
      </div>
      <div className="mb-3 flex gap-2">
        <button className={mode === 'weight' ? 'chip-on' : 'chip'} onClick={() => setMode('weight')}>{t('weight.byWeight')}</button>
        <button className={mode === 'amount' ? 'chip-on' : 'chip'} onClick={() => setMode('amount')}>{t('weight.byAmount')}</button>
      </div>
      {mode === 'weight' ? (
        <div className="flex items-center gap-2">
          <input className="input text-xl" inputMode="numeric" autoFocus value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))} placeholder="350" />
          <span className="text-lg font-semibold">g</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold">₹</span>
          <input className="input text-xl" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="200" />
        </div>
      )}
      <div className="mt-4 flex items-center justify-between">
        <span className="text-lg">{g > 0 ? `${gramsText(g)} = ${formatRupees(price)}` : ''}</span>
        <button className="btn-primary px-6" disabled={g <= 0} onClick={() => onDone(g)}>{t('common.add')}</button>
      </div>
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
