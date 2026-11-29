import { describe, expect, it } from 'vitest'
import { kotText } from './kot'
import { addLine, emptyTicket, kitchenDelta, markAllSent, removeLine, setQuantity } from './order'
import type { CartLine } from './types'

const dal: Omit<CartLine, 'key'> = { itemId: 'dal', name: 'Dal tadka', sellBy: 'portion', portionLabel: 'Full', unitPrice: 16000, quantity: 1, gstRateBp: 500 }
const roti: Omit<CartLine, 'key'> = { itemId: 'roti', name: 'Tandoori roti', sellBy: 'piece', unitPrice: 1500, quantity: 1, gstRateBp: 500 }
const ladoo: Omit<CartLine, 'key'> = { itemId: 'ladoo', name: 'Ladoo', sellBy: 'weight', unitPrice: 48000, quantity: 250, gstRateBp: 0 }

describe('editing a bill', () => {
  it('adds one more of the same item, keeps portions and weights separate', () => {
    let t = addLine(emptyTicket(), roti, 'a')
    t = addLine(t, roti, 'b')
    t = addLine(t, dal, 'c')
    t = addLine(t, { ...dal, portionLabel: 'Half', unitPrice: 9000 }, 'd')
    t = addLine(t, ladoo, 'e')
    t = addLine(t, ladoo, 'f')
    expect(t.lines.map((l) => [l.key, l.quantity])).toEqual([['a', 2], ['c', 1], ['d', 1], ['e', 250], ['f', 250]])
  })
  it('quantity 0 removes; remove works', () => {
    let t = addLine(addLine(emptyTicket(), roti, 'a'), dal, 'b')
    t = setQuantity(t, 'a', 0)
    expect(t.lines.map((l) => l.key)).toEqual(['b'])
    expect(removeLine(t, 'b').lines).toEqual([])
  })
})

describe('kitchen tickets', () => {
  it('sends only what the kitchen has not seen', () => {
    let t = addLine(addLine(emptyTicket(), roti, 'a'), dal, 'b')
    t = setQuantity(t, 'a', 4)
    expect(kitchenDelta(t).map((l) => [l.name, l.quantity])).toEqual([['Tandoori roti', 4], ['Dal tadka', 1]])
    t = markAllSent(t)
    expect(kitchenDelta(t)).toEqual([])
    t = setQuantity(t, 'a', 6) // two more rotis
    t = addLine(t, { ...dal, portionLabel: 'Half', unitPrice: 9000 }, 'c')
    expect(kitchenDelta(t).map((l) => [l.name, l.portionLabel, l.quantity])).toEqual([['Tandoori roti', undefined, 2], ['Dal tadka', 'Half', 1]])
  })
  it('lowering a quantity below what was sent does not ask the kitchen for negatives', () => {
    let t = markAllSent(setQuantity(addLine(emptyTicket(), roti, 'a'), 'a', 5))
    t = setQuantity(t, 'a', 3)
    expect(t.lines[0]!.sent).toBe(3)
    expect(kitchenDelta(t)).toEqual([])
  })
  it('prints a ticket without prices, fitting the paper', () => {
    const lines = kitchenDelta(addLine(addLine(emptyTicket(), roti, 'a'), dal, 'b'))
    const text = kotText({ table: 'Table 4', number: 12, lines, at: new Date('2026-11-29T14:00:00Z'), width: 32 })
    expect(text.split('\n')[0]).toBe('KOT 12  Table 4')
    expect(text).toContain('1 x Tandoori roti')
    expect(text).toContain('1 x Dal tadka (Full)')
    expect(text).not.toMatch(/₹|\d+\.\d\d/)
    for (const l of text.split('\n')) expect(l.length).toBeLessThanOrEqual(32)
  })
})
