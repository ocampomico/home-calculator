import data from '../data/incomeTax.json'

export type FilingStatus = 'single' | 'mfj' | 'hoh'
/** Where each rate starts, as [income, rate]. */
type Steps = [number, number][]
type ByStatus<T> = Record<FilingStatus, T>
type StateTable = { deduction: ByStatus<number>; brackets: Steps | ByStatus<Steps> }

const FEDERAL = data.federal as unknown as { standardDeduction: ByStatus<number>; brackets: ByStatus<Steps>; gains: ByStatus<Steps> }
const STATE_TABLES = data.states as unknown as Record<string, StateTable>
export const TAX_TABLES_YEAR = data.year

export type TaxInputs = {
  /** Before tax, for the whole household. */
  incomePerYear: number
  status: FilingStatus
  /** Two-letter code. Empty, or a state without an income tax, adds no state tax. */
  state: string
  /** Whether investments sit in an ordinary brokerage account, where gains are taxed. */
  taxInvestments: boolean
}

/** Loan balance whose interest can be deducted, fixed by law. California still uses the older, higher one. */
const LOAN_CAP = 750_000
const CA_LOAN_CAP = 1_000_000
const NIIT = { rate: 0.038, over: { single: 200_000, mfj: 250_000, hoh: 200_000 } }
/** Home sale profit that is tax-free after living there for two years. */
export const HOME_EXCLUSION: ByStatus<number> = { single: 250_000, mfj: 500_000, hoh: 250_000 }

function progressive(amount: number, steps: Steps): number {
  let tax = 0
  steps.forEach(([from, rate], i) => {
    const to = steps[i + 1]?.[0] ?? Infinity
    if (amount > from) tax += (Math.min(amount, to) - from) * rate
  })
  return tax
}

/** State income tax with the state's standard deduction and no credits. */
export function stateTax(income: number, status: FilingStatus, state: string, deduction?: number): number {
  const table = STATE_TABLES[state]
  if (!table) return 0
  const steps = Array.isArray(table.brackets) ? table.brackets : table.brackets[status]
  return progressive(Math.max(0, income - (deduction ?? table.deduction[status])), steps)
}

/**
 * Most state and local tax that can be deducted on a federal return: $40,804 in 2027, up 1% a
 * year, then $10,000 from 2030. High incomes lose 30 cents per dollar, down to $10,000.
 */
export function saltCap(year: number, income: number): number {
  if (year >= 2030) return 10_000
  const growth = 1.01 ** (year - 2027)
  return Math.max(10_000, 40_804 * growth - Math.max(0, income - 510_050 * growth) * 0.3)
}

/**
 * Income tax an owner saves in one year against renting. The mortgage interest and property tax
 * only help once they push deductions past the standard one. `inflation` is how far prices have
 * risen since the tables: income and brackets move with it, the fixed legal caps do not.
 */
export function ownerTaxSaving(t: TaxInputs, own: { interest: number; propertyTax: number; balance: number }, year: number, inflation: number): number {
  const income = t.incomePerYear
  const real = (n: number) => n / inflation
  const deductible = (cap: number) => real(own.interest) * Math.min(1, own.balance > 0 ? cap / own.balance : 1)

  const stateRenting = stateTax(income, t.status, t.state)
  let stateOwning = stateRenting
  if (t.state === 'CA') {
    const itemized = deductible(CA_LOAN_CAP) + real(own.propertyTax)
    stateOwning = stateTax(income, t.status, 'CA', Math.max(STATE_TABLES.CA.deduction[t.status], itemized))
  }

  const cap = real(saltCap(year, income * inflation))
  const standard = FEDERAL.standardDeduction[t.status]
  const federal = (deductions: number) => progressive(Math.max(0, income - Math.max(standard, deductions)), FEDERAL.brackets[t.status])
  const renting = federal(Math.min(cap, stateRenting))
  const owning = federal(Math.min(cap, stateOwning + real(own.propertyTax)) + deductible(LOAN_CAP))
  return Math.max(0, renting - owning + stateRenting - stateOwning) * inflation
}

/** Federal and state tax on a long-term gain taken in one year on top of regular income. */
export function gainsTax(t: TaxInputs, gain: number, inflation: number): number {
  if (gain <= 0) return 0
  const income = t.incomePerYear
  const g = gain / inflation
  const taxable = Math.max(0, income - FEDERAL.standardDeduction[t.status])
  // Any deduction the income didn't use shelters part of the gain.
  const taxableGain = Math.max(0, income + g - FEDERAL.standardDeduction[t.status]) - taxable
  const federal = progressive(taxable + taxableGain, FEDERAL.gains[t.status]) - progressive(taxable, FEDERAL.gains[t.status])
  const niit = Math.min(gain, Math.max(0, income * inflation + gain - NIIT.over[t.status])) * NIIT.rate
  const state = stateTax(income + g, t.status, t.state) - stateTax(income, t.status, t.state)
  return (federal + state) * inflation + niit
}

/** Profit on the home that is taxed: the price rise after selling costs, less the tax-free part. */
export function taxableHomeGain(t: TaxInputs, bought: number, soldNet: number, years: number): number {
  return Math.max(0, soldNet - bought - (years >= 2 ? HOME_EXCLUSION[t.status] : 0))
}
