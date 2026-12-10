// The counter/parcel bill being made. Kept in memory and in localStorage, so a page
// reload or a closed app doesn't lose a half-made bill. Table bills live in the
// database instead (db/tables.ts); both use the rules in core/order.ts.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Discount } from '../core/billing'
import { addLine, putBack, removeLine, setQuantity, type RemovedLine, type Ticket } from '../core/order'
import type { CartLine } from '../core/types'
import { newId } from '../db/db'

interface CartState extends Ticket {
  add: (line: Omit<CartLine, 'key'>) => void
  setQuantity: (key: string, quantity: number) => void
  remove: (key: string) => void
  setDiscount: (d: Discount) => void
  clear: () => void
  putBack: (removed: RemovedLine[], discount?: Discount) => void
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      discount: null,
      add: (line) => set((s) => addLine(s, line, newId())),
      setQuantity: (key, quantity) => set((s) => setQuantity(s, key, quantity)),
      remove: (key) => set((s) => removeLine(s, key)),
      setDiscount: (discount) => set({ discount }),
      clear: () => set({ lines: [], discount: null }),
      putBack: (removed, discount) => set((s) => putBack(s, removed, discount)),
    }),
    { name: 'restropos-cart', storage: createJSONStorage(() => localStorage) },
  ),
)
