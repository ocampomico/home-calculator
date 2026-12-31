import { describe, expect, it } from 'vitest'
import { amortize, byYear, firstMonth, monthlyPI, PMI_DROP_LTV, leastToInvest, rentVsBuy, type HomeInputs, type RentInputs } from './mortgage'

const share = (value: number) => ({ unit: 'share' as const, value })
const dollars = (value: number) => ({ unit: 'dollars' as const, value })

const home: HomeInputs = {
  price: 400_000,
  downPct: 0.25,
  rate: 0.06,
  termYears: 30,
  propertyTaxRate: 0.012,
  prop13: true,
  insurancePerYear: 1_800,
  hoaPerMonth: 0,
  pmiRate: 0.005,
  extraPerMonth: 0,
  closingPct: 0.02,
}

const rent: RentInputs = {
  rentPerMonth: 2_500,
  rentersInsurancePerMonth: 20,
  rentGrowth: 0.03,
  appreciation: 0.03,
  investReturn: 0.07,
  maintenanceRate: 0.01,
  costGrowth: 0.03,
  sellingPct: 0.06,
  years: 30,
  upfrontInvest: share(1),
  monthlyInvest: share(1),
}

describe('monthlyPI', () => {
  it('matches the standard formula', () => {
    expect(monthlyPI(300_000, 0.06, 30)).toBeCloseTo(1798.65, 2)
    expect(monthlyPI(200_000, 0.05, 15)).toBeCloseTo(1581.59, 2)
  })
  it('handles a zero rate and an empty loan', () => {
    expect(monthlyPI(360_000, 0, 30)).toBe(1000)
    expect(monthlyPI(0, 0.06, 30)).toBe(0)
  })
})

describe('amortize', () => {
  it('pays the loan off in exactly the term', () => {
    const s = amortize(home)
    expect(s.months).toHaveLength(360)
    expect(s.months.at(-1)!.balance).toBeCloseTo(0, 2)
    const paid = s.months.reduce((a, m) => a + m.principal, 0)
    expect(paid).toBeCloseTo(300_000, 2)
    expect(s.totalInterest).toBeCloseTo(1798.65 * 360 - 300_000, -1)
  })

  it('finishes early and saves interest with extra payments', () => {
    const base = amortize(home)
    const extra = amortize({ ...home, extraPerMonth: 500 })
    expect(extra.months.length).toBeLessThan(base.months.length)
    expect(extra.totalInterest).toBeLessThan(base.totalInterest)
  })

  it('splits a zero rate loan into equal principal payments', () => {
    // With r = 0 the payment is P / n: 300,000 / 360 and 300,000 / 180
    for (const [termYears, payment] of [[30, 300_000 / 360], [15, 300_000 / 180]]) {
      const s = amortize({ ...home, rate: 0, termYears })
      expect(s.months).toHaveLength(termYears * 12)
      expect(s.totalInterest).toBe(0)
      for (const m of s.months) {
        expect(m.interest).toBe(0)
        expect(m.principal).toBeCloseTo(payment, 6)
      }
      expect(s.months.at(-1)!.balance).toBe(0)
    }
  })

  it('pays a 15 year loan off in 180 months', () => {
    // A = P r / (1 - (1 + r)^-n) with P = 300,000, r = 0.06 / 12, n = 180 gives 2,531.570484
    // Total interest is n A - P = 155,682.687146
    const s = amortize({ ...home, termYears: 15 })
    expect(s.payment).toBeCloseTo(2531.570484, 5)
    expect(s.months).toHaveLength(180)
    expect(s.months[0].interest).toBeCloseTo(1500, 6)
    expect(s.months[0].principal).toBeCloseTo(2531.570484 - 1500, 5)
    expect(s.totalInterest).toBeCloseTo(155_682.687146, 4)
  })

  it('matches the closed form balance on a 30 year loan', () => {
    // B_k = P (1 + r)^k - A ((1 + r)^k - 1) / r with P = 300,000, r = 0.005, A = 1,798.651575, k = 60
    // gives 279,163.070468
    expect(amortize(home).months[59].balance).toBeCloseTo(279_163.070468, 4)
  })

  it('pays off on the month the payoff formula gives with extra payments', () => {
    // With T = A + 500 = 2,298.651575, months to payoff are n = -ln(1 - r P / T) / ln(1 + r) = 211.96,
    // so the loan ends in month 212. The last payment is B_211 (1 + r) = 2,204.113593, where
    // B_k = P (1 + r)^k - T ((1 + r)^k - 1) / r. Total interest is 211 T + 2,204.113593 - P = 187,219.596014
    const s = amortize({ ...home, extraPerMonth: 500 })
    expect(s.months).toHaveLength(212)
    const last = s.months.at(-1)!
    expect(last.interest + last.principal).toBeCloseTo(2204.113593, 5)
    expect(s.totalInterest).toBeCloseTo(187_219.596014, 4)
    expect(last.balance).toBe(0)
  })

  it('ends at a balance of exactly 0', () => {
    // The last payment takes whatever is left, so principal paid adds up to the loan
    const cases: Partial<HomeInputs>[] = [{}, { termYears: 15 }, { extraPerMonth: 500 }, { rate: 0 }, { price: 537_123, rate: 0.0725 }]
    for (const patch of cases) {
      const h = { ...home, ...patch }
      const s = amortize(h)
      expect(s.months.at(-1)!.balance).toBe(0)
      expect(s.months.reduce((a, m) => a + m.principal, 0)).toBeCloseTo(h.price * (1 - h.downPct), 6)
    }
  })

  it('charges PMI only above 80% LTV and stops at 78%', () => {
    expect(amortize(home).totalPmi).toBe(0)
    const s = amortize({ ...home, downPct: 0.1 })
    expect(s.months[0].pmi).toBeCloseTo((360_000 * 0.005) / 12, 6)
    const last = s.months[s.pmiLastMonth - 1]
    const next = s.months[s.pmiLastMonth]
    expect(last.balance + last.principal).toBeGreaterThan(400_000 * PMI_DROP_LTV)
    expect(next.pmi).toBe(0)
  })

  it('rolls months into years', () => {
    const rows = byYear(amortize(home).months)
    expect(rows).toHaveLength(30)
    expect(rows[0].interest + rows[0].principal).toBeCloseTo(1798.65 * 12, 0)
  })
})

describe('firstMonth', () => {
  it('adds up PITI', () => {
    const f = firstMonth({ ...home, hoaPerMonth: 300 })
    expect(f.propertyTax).toBeCloseTo(400, 6)
    expect(f.insurance).toBe(150)
    expect(f.total).toBeCloseTo(1798.65 + 400 + 150 + 300, 1)
  })
})

describe('rentVsBuy', () => {
  it('returns a point per year plus the start', () => {
    const res = rentVsBuy(home, rent)
    expect(res.points).toHaveLength(31)
    expect(res.upfront).toBe(108_000)
    expect(res.points[0].rentNetWorth).toBe(108_000)
  })

  it('favors buying when rent is very high', () => {
    expect(rentVsBuy(home, { ...rent, rentPerMonth: 10_000 }).breakEvenYear).toBe(1)
  })

  it('never breaks even when rent is nearly free and homes do not appreciate', () => {
    expect(rentVsBuy(home, { ...rent, rentPerMonth: 100, appreciation: 0 }).breakEvenYear).toBeNull()
  })

  describe('break-even year', () => {
    // No growth, taxes, upkeep or selling costs, so nothing changes but the loan and the money invested
    const flat: RentInputs = {
      ...rent,
      rentersInsurancePerMonth: 0,
      rentGrowth: 0,
      appreciation: 0,
      investReturn: 0,
      maintenanceRate: 0,
      costGrowth: 0,
      sellingPct: 0,
    }
    const bare: HomeInputs = { ...home, downPct: 0, propertyTaxRate: 0, insurancePerYear: 0, pmiRate: 0, closingPct: 0.03 }

    it('is the first year rent paid passes closing costs on a zero rate loan', () => {
      // Price 120,000 over 10 years at 0% is 1,000 a month, all of it equity. The renter starts with
      // 3,600 of closing costs and invests 1,000 - R a month, so buying is ahead once 12 y R >= 3,600.
      // With R = 200 that is 2,400 after year 1 and 4,800 after year 2, so year 2.
      const h = { ...bare, price: 120_000, rate: 0, termYears: 10 }
      expect(rentVsBuy(h, { ...flat, rentPerMonth: 200, years: 10 }).breakEvenYear).toBe(2)
    })

    it('is the first year rent paid passes closing costs plus interest', () => {
      // The buyer's net worth is principal paid, P - B_m. The renter has 9,000 of closing costs plus
      // m (A - R). Buying is ahead once m R - I_m >= 9,000, where I_m = m A - (P - B_m) is interest paid
      // and B_m = P (1 + r)^m - A ((1 + r)^m - 1) / r. With P = 300,000, r = 0.005, A = 1,798.651575
      // that first holds at year 4 for R = 1,700 and year 6 for R = 1,600
      const h = { ...bare, price: 300_000 }
      expect(rentVsBuy(h, { ...flat, rentPerMonth: 1_700 }).breakEvenYear).toBe(4)
      expect(rentVsBuy(h, { ...flat, rentPerMonth: 1_600 }).breakEvenYear).toBe(6)
    })
  })

  it('finds the least a renter has to invest each month to stay ahead', () => {
    // In the second case rent overtakes the cost of owning, so the owner invests in the later years
    const cases = [
      { rentPerMonth: 1_500, appreciation: 0.05, years: 10 },
      { upfrontInvest: share(0.7), rentPerMonth: 1_200, rentGrowth: 0.08, appreciation: 0.02, years: 15 },
    ]
    for (const patch of cases)
      for (const all of [share(1), dollars(5_000)]) {
        const r = { ...rent, ...patch, monthlyInvest: all }
        const least = leastToInvest(home, r)
        expect(least).toBeGreaterThan(0)
        expect(least).toBeLessThan(all.value)
        const end = rentVsBuy(home, { ...r, monthlyInvest: { ...all, value: least } }).points.at(-1)!
        expect(end.rentNetWorth).toBeCloseTo(end.buyNetWorth, 2)
      }
  })

  it('needs nothing each month when the upfront money is enough', () => {
    expect(leastToInvest(home, { ...rent, rentPerMonth: 100, appreciation: 0, years: 10 })).toBe(0)
  })

  it('splits what is freed up between investing and spending', () => {
    const run = (patch: Partial<RentInputs>) => rentVsBuy(home, { ...rent, rentPerMonth: 1_500, investReturn: 0, years: 10, ...patch })
    const net = (r: ReturnType<typeof run>) => r.points.at(-1)!.rentNetWorth
    const all = run({})
    expect(all.rentSpent).toBe(0)
    const half = run({ upfrontInvest: share(0.25), monthlyInvest: share(0.5) })
    expect(net(half)).toBeCloseTo(108_000 * 0.25 + (net(all) - 108_000) * 0.5, 4)
    const fixed = run({ upfrontInvest: dollars(50_000), monthlyInvest: dollars(400) })
    expect(net(fixed)).toBeCloseTo(50_000 + 400 * 120, 4)
    // Invested and spent add up to everything that was freed up
    for (const r of [half, fixed]) expect(net(r) + r.rentSpent).toBeCloseTo(net(all), 4)
  })

  it('never invests more dollars than were freed up', () => {
    const big = rentVsBuy(home, { ...rent, upfrontInvest: dollars(9_000_000), monthlyInvest: dollars(9_000_000) })
    expect(big).toEqual(rentVsBuy(home, rent))
  })

  it('caps assessed value growth under Prop 13', () => {
    const hot = { ...rent, appreciation: 0.08, years: 10 }
    const capped = rentVsBuy(home, hot).points.at(-1)!
    const uncapped = rentVsBuy({ ...home, prop13: false }, hot).points.at(-1)!
    expect(capped.buyCostYear).toBeLessThan(uncapped.buyCostYear)
  })
})
