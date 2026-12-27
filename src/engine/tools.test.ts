import { describe, expect, it } from 'vitest'
import { hydrate } from '../state'
import { homeCost } from './compareHomes'
import { findFlips, tieRent } from './flips'
import { rentVsBuy, type HomeInputs, type RentInputs } from './mortgage'
import { readPlaybook } from './playbook'
import { rateToPayOff, refinance, type RefiInputs } from './refinance'
import type { TaxInputs } from './taxes'

const all = { unit: 'share' as const, value: 1 }
const home: HomeInputs = {
  price: 700_000, downPct: 0.2, rate: 0.065, termYears: 30, propertyTaxRate: 0.0115, prop13: true,
  insurancePerYear: 2_000, hoaPerMonth: 0, pmiRate: 0, extraPerMonth: 0, closingPct: 0.025,
}
const rent: RentInputs = {
  rentPerMonth: 3_500, rentersInsurancePerMonth: 20, rentGrowth: 0.03, appreciation: 0.035, investReturn: 0.07,
  maintenanceRate: 0.01, costGrowth: 0.03, sellingPct: 0.06, years: 10, upfrontInvest: all, monthlyInvest: all,
}
const tax: TaxInputs = { incomePerYear: 250_000, status: 'mfj', state: 'CA', taxInvestments: true }
const ahead = (h: HomeInputs, r: RentInputs, t: TaxInputs | null) => {
  const end = rentVsBuy(h, r, t).points.at(-1)!
  return end.buyNetWorth - end.rentNetWorth
}

describe('rentVsBuy with taxes', () => {
  it('takes the yearly saving off the cost of owning', () => {
    const without = rentVsBuy(home, rent).points[1]
    const point = rentVsBuy(home, rent, tax).points[1]
    expect(point.taxSavedYear).toBeGreaterThan(0)
    expect(without.buyCostYear - point.buyCostYear).toBeCloseTo(point.taxSavedYear, 6)
  })

  it('taxes only growth, and only in a taxable account', () => {
    const flat = rentVsBuy(home, { ...rent, investReturn: 0 }, tax).points.at(-1)!
    expect(flat.rentExitTax).toBeCloseTo(0, 6)
    const taxable = rentVsBuy(home, rent, tax).points.at(-1)!
    const sheltered = rentVsBuy(home, rent, { ...tax, taxInvestments: false }).points.at(-1)!
    expect(taxable.rentExitTax).toBeGreaterThan(0)
    expect(sheltered.rentExitTax).toBe(0)
    expect(sheltered.rentNetWorth - taxable.rentNetWorth).toBeCloseTo(taxable.rentExitTax, 6)
  })
})

describe('findFlips', () => {
  it('finds values where the winner really changes', () => {
    for (const t of [null, tax]) {
      const today = ahead(home, rent, t) >= 0
      const flips = findFlips(home, rent, t)
      expect(flips.some((f) => f.at !== null)).toBe(true)
      for (const { id, now, at } of flips) {
        if (at === null) continue
        const past = id === 'years' ? at : at + (at - now) * 1e-3
        const short = id === 'years' ? at - Math.sign(at - now) : at - (at - now) * 1e-3
        const run = (v: number) =>
          (id === 'rate' ? ahead({ ...home, rate: v }, rent, t) : ahead(home, { ...rent, [id]: v }, t)) >= 0
        expect(run(past)).toBe(!today)
        expect(run(short)).toBe(today)
      }
    }
  })
})

describe('tieRent', () => {
  it('is the rent where the two sides meet', () => {
    for (const t of [null, tax]) {
      const tie = tieRent(home, rent, t)!
      expect(Math.abs(ahead(home, { ...rent, rentPerMonth: tie }, t))).toBeLessThan(5)
      expect(ahead(home, { ...rent, rentPerMonth: tie * 0.95 }, t)).toBeLessThan(0)
      expect(ahead(home, { ...rent, rentPerMonth: tie * 1.05 }, t)).toBeGreaterThan(0)
    }
  })

  it('says when no rent changes the answer', () => {
    const spend = { ...rent, monthlyInvest: { unit: 'share' as const, value: 0 } }
    expect(tieRent(home, { ...spend, upfrontInvest: { unit: 'share', value: 0 } }, null)).toBe(0)
    expect(tieRent(home, { ...spend, appreciation: 0, years: 5 }, null)).toBeNull()
  })
})

describe('refinance', () => {
  const loan: RefiInputs = { balance: 400_000, rate: 0.07, yearsLeft: 28, newRate: 0.06, newTermYears: 28, costs: 8_000, yearsStaying: 7 }

  it('pays back in about costs divided by the interest saved', () => {
    const r = refinance(loan)
    // 1% of $400,000 is $333 of interest in the first month.
    expect(r.breakEvenMonth).toBeGreaterThanOrEqual(24)
    expect(r.breakEvenMonth).toBeLessThanOrEqual(26)
    expect(r.gain).toBeGreaterThan(0)
  })

  it('gives no credit for only stretching the loan', () => {
    const r = refinance({ ...loan, newRate: 0.07, newTermYears: 30, costs: 0 })
    expect(r.newPayment).toBeLessThan(r.oldPayment)
    // Slightly behind, from interest on the balance that is paid down later.
    expect(r.gain).toBeLessThan(0)
    expect(refinance({ ...loan, newRate: 0.07, newTermYears: 30 }).breakEvenMonth).toBeNull()
  })

  it('finds the rate that just covers the costs', () => {
    const rate = rateToPayOff(loan)!
    expect(rate).toBeLessThan(0.07)
    expect(refinance({ ...loan, newRate: rate }).gain).toBeCloseTo(0, 2)
  })
})

describe('homeCost', () => {
  const income = { incomePerYear: 250_000, debtPerMonth: 0, downCash: null, housingShare: 0.28, debtShare: 0.36 }
  it('adds up, and only charges PMI under 20% down', () => {
    const shared = { ...home, pmiRate: 0.005 }
    const c = homeCost(shared, home, rent, income)
    expect(c.net).toBeCloseTo(c.paid - c.back, 6)
    expect(c.payment).toBeCloseTo(homeCost({ ...shared, pmiRate: 0 }, home, rent, income).payment, 6)
    const low = homeCost(shared, { ...home, downPct: 0.1 }, rent, income).payment - homeCost({ ...shared, pmiRate: 0 }, { ...home, downPct: 0.1 }, rent, income).payment
    expect(low).toBeCloseTo((630_000 * 0.005) / 12, 6)
  })
})

describe('readPlaybook', () => {
  const save = {
    profile: { salary: 120_000, bonusAnnual: 10_000, filingStatus: 'mfj', state: 'WA', partner: { salary: 80_000 } },
    foo: { cash: 30_000, debts: [{ kind: 'other', balance: 9_000, minPayment: 250 }, { kind: 'mortgage', balance: 300_000, minPayment: 2_000 }, { kind: 'other', balance: 0, minPayment: 90 }] },
  }
  it('reads the household numbers', () => {
    expect(readPlaybook(JSON.stringify(save))).toEqual({ incomePerYear: 210_000, status: 'mfj', state: 'WA', debtPerMonth: 250, cash: 30_000 })
  })
  it('ignores a missing, broken, or empty save', () => {
    for (const raw of [null, '', '{', '[]', '"x"', '{"profile":{"salary":"1"}}', '{"profile":null}']) expect(readPlaybook(raw)).toBeNull()
  })
})

describe('saves from before these features', () => {
  it('gets the defaults', () => {
    const s = hydrate({ home: { price: 650_000 } })
    expect(s.home.price).toBe(650_000)
    expect(s.tax.on).toBe(true)
    expect(s.other).toBeNull()
  })

  it('keeps the second home of an older comparison', () => {
    const second = { name: 'B', price: 500_000, downPct: 0.2, propertyTaxRate: 0.01, insurancePerYear: 1_500, hoaPerMonth: 90 }
    expect(hydrate({ homes: [second, second] }).other?.price).toBe(500_000)
    for (const homes of [[{ name: 'A' }, null], 'x', []]) expect(hydrate({ homes }).other).toBeNull()
  })
})
