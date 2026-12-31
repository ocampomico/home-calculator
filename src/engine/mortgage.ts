import { gainsTax, ownerTaxSaving, taxableHomeGain, TAX_TABLES_YEAR, type TaxInputs } from './taxes'

/** All rates are annual and written as decimals (6.5% is 0.065). */
export type HomeInputs = {
  price: number
  downPct: number
  rate: number
  termYears: number
  propertyTaxRate: number
  /** California Prop 13: assessed value grows at most 2% a year. */
  prop13: boolean
  insurancePerYear: number
  hoaPerMonth: number
  /** Annual PMI premium as a share of the original loan, charged while LTV is above 78%. */
  pmiRate: number
  extraPerMonth: number
  closingPct: number
}

/** Part of some money to invest: a share of it from 0 to 1, or dollars up to all of it. */
export type Portion = { unit: 'share' | 'dollars'; value: number }

export const portionOf = (total: number, p: Portion) => (p.unit === 'share' ? total * p.value : Math.min(total, p.value))

export type RentInputs = {
  rentPerMonth: number
  rentersInsurancePerMonth: number
  rentGrowth: number
  appreciation: number
  investReturn: number
  maintenanceRate: number
  /** Growth of insurance, HOA, and other fixed costs. */
  costGrowth: number
  sellingPct: number
  years: number
  /** How much of the down payment and closing costs a renter invests. The rest is spent. */
  upfrontInvest: Portion
  /** How much of the monthly savings whoever has the cheaper housing invests. */
  monthlyInvest: Portion
}

export const PROP13_CAP = 0.02
/** PMI ends automatically once the balance reaches 78% of the original value. */
export const PMI_DROP_LTV = 0.78

export const loanAmount = (h: HomeInputs) => Math.max(0, h.price * (1 - h.downPct))

/** Fixed monthly principal and interest. */
export function monthlyPI(principal: number, rate: number, termYears: number): number {
  const n = Math.round(termYears * 12)
  if (principal <= 0 || n <= 0) return 0
  const r = rate / 12
  if (r === 0) return principal / n
  return (principal * r) / (1 - (1 + r) ** -n)
}

export type Month = {
  /** 1-based month number. */
  n: number
  interest: number
  principal: number
  pmi: number
  balance: number
}

export type Schedule = {
  payment: number
  months: Month[]
  totalInterest: number
  totalPmi: number
  /** Month PMI was last charged, or 0 if never. */
  pmiLastMonth: number
}

export function amortize(h: HomeInputs, extraPerMonth = h.extraPerMonth): Schedule {
  const loan = loanAmount(h)
  const payment = monthlyPI(loan, h.rate, h.termYears)
  const r = h.rate / 12
  const pmiMonthly = loan > h.price * 0.8 ? (loan * h.pmiRate) / 12 : 0
  const months: Month[] = []
  let balance = loan
  let totalInterest = 0
  let totalPmi = 0
  let pmiLastMonth = 0
  const cap = Math.round(h.termYears * 12)

  for (let n = 1; balance > 0.005 && n <= cap; n++) {
    const pmi = pmiMonthly && balance > h.price * PMI_DROP_LTV ? pmiMonthly : 0
    const interest = balance * r
    const due = payment - interest + Math.max(0, extraPerMonth)
    // Floating point error can leave a fraction of a cent after the last payment, so that payment clears it
    const principal = balance - due <= 0.005 ? balance : due
    balance -= principal
    totalInterest += interest
    totalPmi += pmi
    if (pmi) pmiLastMonth = n
    months.push({ n, interest, principal, pmi, balance })
  }
  return { payment, months, totalInterest, totalPmi, pmiLastMonth }
}

export type FirstMonth = {
  principalInterest: number
  propertyTax: number
  insurance: number
  hoa: number
  pmi: number
  total: number
}

export function firstMonth(h: HomeInputs): FirstMonth {
  const s = amortize(h, 0)
  const principalInterest = s.payment
  const propertyTax = (h.price * h.propertyTaxRate) / 12
  const insurance = h.insurancePerYear / 12
  const pmi = s.months[0]?.pmi ?? 0
  return {
    principalInterest,
    propertyTax,
    insurance,
    hoa: h.hoaPerMonth,
    pmi,
    total: principalInterest + propertyTax + insurance + h.hoaPerMonth + pmi,
  }
}

export type YearRow = { year: number; interest: number; principal: number; pmi: number; balance: number }

export function byYear(months: Month[]): YearRow[] {
  const rows: YearRow[] = []
  for (const m of months) {
    const year = Math.ceil(m.n / 12)
    let row = rows[year - 1]
    if (!row) rows.push((row = { year, interest: 0, principal: 0, pmi: 0, balance: m.balance }))
    row.interest += m.interest
    row.principal += m.principal
    row.pmi += m.pmi
    row.balance = m.balance
  }
  return rows
}

export type RentBuyPoint = {
  year: number
  homeValue: number
  balance: number
  /** Home value minus loan balance minus selling costs. */
  equity: number
  buyPortfolio: number
  buyNetWorth: number
  rentNetWorth: number
  buyCostYear: number
  rentCostYear: number
  /** Income tax saved that year by deducting interest and property tax. Already taken off the cost to own. */
  taxSavedYear: number
  /** Tax due on the home sale and investments if everything is sold that year. Already out of net worth. */
  buyExitTax: number
  rentExitTax: number
}

export type RentBuyResult = {
  points: RentBuyPoint[]
  /** First year buying is ahead, or null if renting stays ahead for the whole horizon. */
  breakEvenYear: number | null
  /** Down payment and closing costs. */
  upfront: number
  /** Money freed up over the whole period and not invested. */
  rentSpent: number
  buySpent: number
}

/** Average a renter saves on housing each month of that year. Negative when renting costs more. */
export const monthlySaved = (p: RentBuyPoint) => (p.buyCostYear - p.rentCostYear) / 12

/**
 * When renting is ahead, the least that has to be invested each month to keep it there, in the
 * same unit as `monthlyInvest`. 0 when the upfront money is enough by itself.
 */
export function leastToInvest(h: HomeInputs, r: RentInputs, t: TaxInputs | null = null): number {
  const rentAhead = (value: number) => {
    const { points } = rentVsBuy(h, { ...r, monthlyInvest: { ...r.monthlyInvest, value } }, t)
    const end = points[points.length - 1]
    return end.rentNetWorth >= end.buyNetWorth
  }
  if (rentAhead(0)) return 0
  let low = 0
  let high = r.monthlyInvest.value
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2
    if (rentAhead(mid)) high = mid
    else low = mid
  }
  return high
}

/**
 * Month-by-month simulation. Whoever's housing is cheaper invests a share of the difference, and the
 * renter invests a share of the down payment and closing costs on day one. What isn't invested is
 * spent and left out of net worth.
 * With `t`, owning costs less by the income tax it saves, and both sides pay tax on their gains.
 * Without it, income taxes are ignored on both sides.
 */
export function rentVsBuy(h: HomeInputs, r: RentInputs, t: TaxInputs | null = null): RentBuyResult {
  const loan = loanAmount(h)
  const upfront = h.price * h.downPct + h.price * h.closingPct
  const upfrontInvested = portionOf(upfront, r.upfrontInvest)
  const schedule = amortize(h, 0)
  const monthlyGrowth = (rate: number) => (1 + rate) ** (1 / 12) - 1
  const gInvest = monthlyGrowth(r.investReturn)
  const gHome = monthlyGrowth(r.appreciation)
  const assessedGrowth = h.prop13 ? Math.min(r.appreciation, PROP13_CAP) : r.appreciation

  let homeValue = h.price
  let assessed = h.price
  let balance = loan
  let rent = r.rentPerMonth
  let fixedCostFactor = 1
  let buyPortfolio = 0
  let rentPortfolio = upfrontInvested
  // What was put in, so only the growth is taxed.
  let buyBasis = 0
  let rentBasis = upfrontInvested
  let taxSavedYear = 0
  let rentSpent = upfront - upfrontInvested
  let buySpent = 0
  let buyCostYear = 0
  let rentCostYear = 0

  /** Tax on selling the home and both portfolios after `year` years. */
  const exitTax = (year: number, basis: number, portfolio: number, soldNet: number | null) => {
    if (!t) return 0
    const home = soldNet === null ? 0 : taxableHomeGain(t, h.price, soldNet, year)
    return gainsTax(t, home + (t.taxInvestments ? Math.max(0, portfolio - basis) : 0), (1 + r.costGrowth) ** year)
  }

  const points: RentBuyPoint[] = [
    {
      year: 0,
      homeValue,
      balance,
      equity: homeValue - balance - homeValue * r.sellingPct,
      buyPortfolio: 0,
      buyNetWorth: homeValue - balance - homeValue * r.sellingPct,
      rentNetWorth: rentPortfolio,
      buyCostYear: 0,
      rentCostYear: 0,
      taxSavedYear: 0,
      buyExitTax: 0,
      rentExitTax: 0,
    },
  ]
  let breakEvenYear: number | null = null

  for (let m = 1; m <= Math.round(r.years * 12); m++) {
    if (t && m % 12 === 1) {
      const months = schedule.months.slice(m - 1, m + 11)
      const interest = months.reduce((s, x) => s + x.interest, 0)
      const owed = months.reduce((s, x) => s + x.balance + x.principal, 0) / 12
      const year = (m - 1) / 12
      taxSavedYear = ownerTaxSaving(t, { interest, propertyTax: assessed * h.propertyTaxRate, balance: owed }, TAX_TABLES_YEAR + year, fixedCostFactor)
    }
    const sched = schedule.months[m - 1]
    const pi = sched ? sched.interest + sched.principal : 0
    const pmi = sched?.pmi ?? 0
    balance = sched ? sched.balance : 0

    const buyCost =
      pi +
      pmi +
      (assessed * h.propertyTaxRate) / 12 +
      ((h.insurancePerYear / 12) + h.hoaPerMonth) * fixedCostFactor +
      (homeValue * r.maintenanceRate) / 12 -
      taxSavedYear / 12
    const rentCost = rent + r.rentersInsurancePerMonth * fixedCostFactor
    buyCostYear += buyCost
    rentCostYear += rentCost

    buyPortfolio *= 1 + gInvest
    rentPortfolio *= 1 + gInvest
    const rentSaves = Math.max(0, buyCost - rentCost)
    const buySaves = Math.max(0, rentCost - buyCost)
    const rentInvests = portionOf(rentSaves, r.monthlyInvest)
    const buyInvests = portionOf(buySaves, r.monthlyInvest)
    rentPortfolio += rentInvests
    buyPortfolio += buyInvests
    rentBasis += rentInvests
    buyBasis += buyInvests
    rentSpent += rentSaves - rentInvests
    buySpent += buySaves - buyInvests

    homeValue *= 1 + gHome

    if (m % 12 === 0) {
      const year = m / 12
      const equity = homeValue - balance - homeValue * r.sellingPct
      const buyExitTax = exitTax(year, buyBasis, buyPortfolio, homeValue * (1 - r.sellingPct))
      const rentExitTax = exitTax(year, rentBasis, rentPortfolio, null)
      const buyNetWorth = equity + buyPortfolio - buyExitTax
      const rentNetWorth = rentPortfolio - rentExitTax
      points.push({ year, homeValue, balance, equity, buyPortfolio, buyNetWorth, rentNetWorth, buyCostYear, rentCostYear, taxSavedYear, buyExitTax, rentExitTax })
      if (breakEvenYear === null && buyNetWorth >= rentNetWorth) breakEvenYear = year
      buyCostYear = 0
      rentCostYear = 0
      rent *= 1 + r.rentGrowth
      assessed *= 1 + assessedGrowth
      fixedCostFactor *= 1 + r.costGrowth
    }
  }
  return { points, breakEvenYear, upfront, rentSpent, buySpent }
}
