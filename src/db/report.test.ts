import { describe, expect, it } from 'vitest'
import type { Bill } from '../core/types'
import { salesBuckets } from './report'

const bill = (at: Date, total: number, status: Bill['status'] = 'paid') =>
  ({ createdAt: at.toISOString(), status, totals: { total } }) as unknown as Bill

describe('sales chart buckets', () => {
  it('one bar per day, days without sales included, cancelled bills left out', () => {
    const start = new Date(2026, 11, 1)
    const end = new Date(2026, 11, 11) // 1–10 Dec
    const { by, buckets } = salesBuckets([
      bill(new Date(2026, 11, 3, 10), 6000),
      bill(new Date(2026, 11, 3, 19), 4000),
      bill(new Date(2026, 11, 3, 20), 9900, 'cancelled'),
      bill(new Date(2026, 11, 10, 9), 2500),
    ], start, end)
    expect(by).toBe('day')
    expect(buckets).toHaveLength(10)
    expect(buckets[2]).toMatchObject({ key: '2026-12-03', total: 10000, bills: 2 })
    expect(buckets[9]).toMatchObject({ key: '2026-12-10', total: 2500, bills: 1 })
    expect(buckets.filter((b) => b.total === 0)).toHaveLength(8)
  })
  it('one bar per month for long ranges', () => {
    const { by, buckets } = salesBuckets([bill(new Date(2026, 9, 5), 100)], new Date(2026, 8, 1), new Date(2026, 11, 11))
    expect(by).toBe('month')
    expect(buckets.map((b) => b.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12'])
    expect(buckets[1]!.total).toBe(100)
  })
})
