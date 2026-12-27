import { expect, it } from 'vitest'
import { rentVsBuy } from './mortgage'
import type { FilingStatus } from './taxes'

// End net worth from a separate model written from scratch, which uses closed-form loan balances.
// It agreed with this engine on 3,000 random sets of inputs.
const CASES = [
  ['California couple', {price: 700000, down: 0.2, term: 30, rate: 0.0721, closing: 0.02, ptr: 0.01159, p13: true, ins: 1710, hoa: 0, pmi: 0, rent: 3500, ri: 20, rg: 0.03, app: 0.035, inv: 0.07, mnt: 0.01, cg: 0.03, sell: 0.06, years: 10, si: 1, sm: 1, tax: true, ti: true, income: 200000, fs: 'mfj', state: 'CA'}, 445277.17, 403828.20],
  ['no taxes, 10% down, 15 years', {price: 700000, down: 0.1, term: 30, rate: 0.0721, closing: 0.02, ptr: 0.01159, p13: true, ins: 1710, hoa: 0, pmi: 0.005, rent: 3500, ri: 20, rg: 0.03, app: 0.035, inv: 0.07, mnt: 0.01, cg: 0.03, sell: 0.06, years: 15, si: 1, sm: 1, tax: false, ti: true, income: 200000, fs: 'mfj', state: 'CA'}, 632295.38, 833868.01],
  ['past the end of a 15 year loan, single in Texas', {price: 700000, down: 0.2, term: 15, rate: 0.0721, closing: 0.02, ptr: 0.01159, p13: false, ins: 1710, hoa: 0, pmi: 0, rent: 5000, ri: 20, rg: 0.03, app: 0.035, inv: 0.07, mnt: 0.01, cg: 0.03, sell: 0.06, years: 20, si: 1, sm: 1, tax: true, ti: true, income: 200000, fs: 'single', state: 'TX'}, 1645530.83, 702108.04],
] as const

it.each(CASES)('matches the separate model: %s', (_, c, buy, rent) => {
  const share = (value: number) => ({ unit: 'share' as const, value })
  const { points } = rentVsBuy(
    { price: c.price, downPct: c.down, rate: c.rate, termYears: c.term, propertyTaxRate: c.ptr, prop13: c.p13, insurancePerYear: c.ins, hoaPerMonth: c.hoa, pmiRate: c.pmi, extraPerMonth: 0, closingPct: c.closing },
    { rentPerMonth: c.rent, rentersInsurancePerMonth: c.ri, rentGrowth: c.rg, appreciation: c.app, investReturn: c.inv, maintenanceRate: c.mnt, costGrowth: c.cg, sellingPct: c.sell, years: c.years, upfrontInvest: share(c.si), monthlyInvest: share(c.sm) },
    c.tax ? { incomePerYear: c.income, status: c.fs as FilingStatus, state: c.state, taxInvestments: c.ti } : null,
  )
  const end = points.at(-1)!
  expect(end.buyNetWorth).toBeCloseTo(buy, 1)
  expect(end.rentNetWorth).toBeCloseTo(rent, 1)
})
