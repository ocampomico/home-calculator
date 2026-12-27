import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME, DEFAULT_INCOME } from '../state'
import { affordable, incomeNeeded } from './afford'
import { firstMonth } from './mortgage'

const home = DEFAULT_HOME
const income = { ...DEFAULT_INCOME, incomePerYear: 150_000, debtPerMonth: 0 }

/** The payment fits at this price and no longer fits $1,000 higher. */
function expectHighest(h: typeof home, i: typeof income) {
  const r = affordable(h, i)
  const paymentAt = (price: number) => firstMonth({ ...h, price, downPct: i.downCash === null ? 0.2 : Math.min(1, i.downCash / price) }).total
  expect(r.payment).toBeCloseTo(paymentAt(r.price), 6)
  expect(r.payment).toBeLessThanOrEqual(r.maxPayment)
  expect(paymentAt(r.price + 1_000)).toBeGreaterThan(r.maxPayment)
  return r
}

describe('affordable', () => {
  it('finds the highest price that fits 28% of gross income', () => {
    const r = expectHighest(home, income)
    expect(r.limitedBy).toBe('housing')
    expect(r.maxPayment).toBeCloseTo(3_500, 6)
    expect(r.downPct).toBe(0.2)
  })

  it('counts HOA', () => {
    expect(expectHighest({ ...home, hoaPerMonth: 300 }, income).price).toBeLessThan(affordable(home, income).price)
  })

  it('uses the cash on hand, with PMI when it is under 20%', () => {
    const prices = [0, 20_000, 60_000, 90_000, 97_000, 150_000, 400_000, 3_000_000].map((downCash) => {
      const r = expectHighest(home, { ...income, downCash })
      expect(r.price * r.downPct).toBeCloseTo(Math.min(downCash, r.price), 4)
      return r.price
    })
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
  })

  it('ignores the down payment set for the mortgage', () => {
    expect(affordable({ ...home, downPct: 0.5 }, income).price).toBe(affordable(home, income).price)
  })

  it('switches to the total debt share when other debt is high', () => {
    // 36% of 12,500 is 4,500, less 1,500 of debt
    const r = affordable(home, { ...income, debtPerMonth: 1_500 })
    expect(r.limitedBy).toBe('debt')
    expect(r.maxPayment).toBeCloseTo(3_000, 6)
  })

  it('is 0 when nothing is left for a payment', () => {
    expect(affordable(home, { ...income, incomePerYear: 0 }).price).toBe(0)
    expect(affordable(home, { ...income, debtPerMonth: 9_000 }).price).toBe(0)
  })
})

describe('incomeNeeded', () => {
  it('is the inverse of affordable', () => {
    for (const debtPerMonth of [0, 1_500]) {
      const i = { ...income, debtPerMonth }
      const { price, downPct } = affordable(home, i)
      const needed = incomeNeeded({ ...home, price, downPct }, i)
      // The price is rounded down to $1,000, so a little less income is enough
      expect(needed).toBeLessThanOrEqual(150_000)
      expect(needed).toBeGreaterThan(149_500)
    }
  })
})
