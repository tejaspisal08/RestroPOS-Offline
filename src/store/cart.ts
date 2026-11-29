// The bill being made at the counter. Kept in memory and in localStorage, so a page
// reload or a closed app doesn't lose a half-made bill.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Discount } from '../core/billing'
import type { CartLine } from '../core/types'
import { newId } from '../db/db'

interface CartState {
  lines: CartLine[]
  discount: Discount
  add: (line: Omit<CartLine, 'key'>) => void
  setQuantity: (key: string, quantity: number) => void
  remove: (key: string) => void
  setDiscount: (d: Discount) => void
  clear: () => void
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      discount: null,
      add: (line) =>
        set((s) => {
          // Same piece/portion item again: one more of it. Weighed items stay separate lines.
          const same = line.sellBy !== 'weight' && s.lines.find((l) => l.itemId === line.itemId && l.portionLabel === line.portionLabel && l.unitPrice === line.unitPrice)
          if (same) return { lines: s.lines.map((l) => (l === same ? { ...l, quantity: l.quantity + line.quantity } : l)) }
          return { lines: [...s.lines, { ...line, key: newId() }] }
        }),
      setQuantity: (key, quantity) =>
        set((s) => ({ lines: quantity <= 0 ? s.lines.filter((l) => l.key !== key) : s.lines.map((l) => (l.key === key ? { ...l, quantity } : l)) })),
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => l.key !== key) })),
      setDiscount: (discount) => set({ discount }),
      clear: () => set({ lines: [], discount: null }),
    }),
    { name: 'restropos-cart', storage: createJSONStorage(() => localStorage) },
  ),
)
