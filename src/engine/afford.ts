import { firstMonth, monthlyPI, type HomeInputs } from './mortgage'

/** Shares are of gross income, written as decimals. */
export type IncomeInputs = {
  incomePerYear: number
  /** Car, student loan, and card payments. */
  debtPerMonth: number
  /** Cash for the down payment; null assumes 20% of the price. */
  downCash: number | null
  /** Most of the income that should go to the full house payment. */
  housingShare: number
  /** Most of the income that should go to the house payment and other debt together. */
  debtShare: number
}

export type Affordable = {
  /** Rounded down to the nearest $1,000, so the payment stays inside the limit. */
  price: number
  downPct: number
  /** The full first payment at that price. */
  payment: number
  /** Most the full monthly payment can be. */
  maxPayment: number
  /** Which of the two shares set the payment. */
  limitedBy: 'housing' | 'debt'
}

/** Down payment assumed until the user says how much cash they have. */
export const TYPICAL_DOWN = 0.2

/**
 * Highest price whose first full payment (loan, tax, insurance, HOA, PMI) fits both shares of
 * income. The down payment is the cash on hand, not `h.downPct`.
 */
export function affordable(h: HomeInputs, i: IncomeInputs): Affordable {
  const monthly = i.incomePerYear / 12
  const housing = monthly * i.housingShare
  const withDebt = monthly * i.debtShare - i.debtPerMonth
  const maxPayment = Math.max(0, Math.min(housing, withDebt))
  const left = maxPayment - h.insurancePerYear / 12 - h.hoaPerMonth
  const price = left > 0 ? Math.floor(highestPrice(left, i.downCash, h) / 1000) * 1000 : 0
  const downPct = i.downCash === null || price <= 0 ? TYPICAL_DOWN : Math.min(1, i.downCash / price)
  return {
    price,
    downPct,
    payment: firstMonth({ ...h, price, downPct }).total,
    maxPayment,
    limitedBy: withDebt < housing ? 'debt' : 'housing',
  }
}

/** Solves for the price that uses up `left` a month on the loan, tax, and PMI. */
function highestPrice(left: number, cash: number | null, h: HomeInputs): number {
  const loan = monthlyPI(1, h.rate, h.termYears)
  const tax = h.propertyTaxRate / 12
  const pmi = h.pmiRate / 12
  if (cash === null) return left / (loan * (1 - TYPICAL_DOWN) + tax)
  const withoutPmi = (left + cash * loan) / (loan + tax)
  // Cash covers the whole price, so only the tax limits it.
  if (withoutPmi < cash) return left / tax
  const pmiStartsAt = cash / TYPICAL_DOWN
  if (withoutPmi <= pmiStartsAt) return withoutPmi
  return Math.max(pmiStartsAt, (left + cash * (loan + pmi)) / (loan + pmi + tax))
}

/** Yearly income at which the home's payment fits both shares. */
export function incomeNeeded(h: HomeInputs, i: IncomeInputs): number {
  const { total } = firstMonth(h)
  if (i.housingShare <= 0 || i.debtShare <= 0) return 0
  return 12 * Math.max(total / i.housingShare, (total + i.debtPerMonth) / i.debtShare)
}
