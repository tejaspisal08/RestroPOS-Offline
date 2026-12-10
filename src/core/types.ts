import type { Paise } from './money'

export type ShopType = 'bakery' | 'sweets' | 'dhaba' | 'restaurant' | 'cafe' | 'other'

/** none: not GST-registered. composition: registered under composition (no tax shown,
 *  bill of supply). regular: tax per item, CGST + SGST. */
export type GstMode = 'none' | 'composition' | 'regular'

export interface Shop {
  id: 'shop'
  name: string
  type: ShopType
  phone?: string
  address?: string
  gstin?: string
  fssai?: string
  gstMode: GstMode
  /** Menu prices already include GST (usual for counters) */
  pricesIncludeTax: boolean
  /** Round the bill total to the nearest rupee */
  roundOff: boolean
  upiId?: string
  billPrefix?: string
  billFooter?: string
  paperWidth: 58 | 80
  language: 'en' | 'hi' | 'mr'
  /** Dhabas/restaurants: running bills per table, with kitchen tickets (KOT) */
  tablesEnabled?: boolean
  createdAt: string
}

export type SellBy = 'piece' | 'weight' | 'portion'

export interface Portion {
  id: string
  label: string // "Half", "Full", "500 g"
  price: Paise
}

export interface Category {
  id: string
  name: string
  sortOrder: number
}

export interface Item {
  id: string
  name: string
  categoryId: string
  sellBy: SellBy
  /** piece: price per piece; weight: price per kg; portion: unused (see portions) */
  price: Paise
  portions?: Portion[]
  /** GST rate in basis points: 500 = 5%, 1800 = 18% */
  gstRateBp: number
  hsn?: string
  favourite: boolean
  active: boolean
  sortOrder: number
}

/** What the cashier has put on the bill (before totals) */
export interface CartLine {
  key: string
  itemId: string
  name: string
  sellBy: SellBy
  portionLabel?: string
  /** piece/portion: price per unit; weight: price per kg */
  unitPrice: Paise
  /** piece/portion: count; weight: grams */
  quantity: number
  gstRateBp: number
  hsn?: string
}

/** A line on a running table bill: how much of it the kitchen already has (KOT) */
export interface OrderLine extends CartLine {
  sent?: number
}

export interface DiningTable {
  id: string
  name: string // "Table 4", "Garden 2"
  sortOrder: number
}

/** The running bill of an occupied table (deleted when the table pays) */
export interface OpenOrder {
  tableId: string
  lines: OrderLine[]
  discount: import('./billing').Discount
  openedAt: string
  updatedAt: string
}

export interface BillLine extends CartLine {
  gross: Paise // before discount
  discount: Paise
  taxable: Paise
  cgst: Paise
  sgst: Paise
  total: Paise // what the customer pays for this line
}

export interface BillTotals {
  gross: Paise
  discount: Paise
  taxable: Paise
  cgst: Paise
  sgst: Paise
  roundOff: Paise
  total: Paise
}

export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit'

export interface Payment {
  mode: PaymentMode
  amount: Paise
}

export interface Bill {
  id: string
  number: string // "2627/00042"
  fy: string // "2627"
  seq: number
  createdAt: string // ISO
  gstMode: GstMode
  pricesIncludeTax: boolean
  lines: BillLine[]
  totals: BillTotals
  payments: Payment[]
  /** cash handed over by the customer, for the change shown on screen and bill */
  cashTendered?: Paise
  customer?: { name?: string; phone?: string }
  note?: string
  /** Table name for dine-in bills */
  table?: string
  status: 'paid' | 'cancelled'
  cancelled?: { at: string; reason: string }
}

/**
 * Udhaar paid back. Kept beside the bill, never written into it: bills are never edited
 * after saving. One per bill (the whole udhaar amount), on the day it was received.
 */
export interface CreditPayment {
  id: string
  billId: string
  amount: Paise
  mode: 'cash' | 'upi' | 'card'
  at: string // ISO, when the money came in
}
