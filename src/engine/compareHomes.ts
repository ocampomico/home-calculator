import { incomeNeeded, type IncomeInputs } from './afford'
import { amortize, firstMonth, rentVsBuy, type HomeInputs, type RentInputs } from './mortgage'

/** What differs from one home to the next. The loan terms are shared. */
export type HomeOption = Pick<HomeInputs, 'price' | 'downPct' | 'propertyTaxRate' | 'insurancePerYear' | 'hoaPerMonth'>

export type HomeCost = {
  payment: number
  upfront: number
  interest: number
  incomeNeeded: number
  /** Paid in over the years: upfront money, the monthly payment, and maintenance. */
  paid: number
  /** Cash back from selling at the end, after the loan and selling costs. */
  back: number
  net: number
}

export function homeCost(shared: HomeInputs, option: HomeOption, r: RentInputs, income: IncomeInputs): HomeCost {
  // PMI only applies under 20% down, and the shared rate may have been cleared for the Mortgage tab's own down payment.
  const home = { ...shared, ...option, pmiRate: option.downPct >= 0.2 ? 0 : shared.pmiRate }
  const { points, upfront } = rentVsBuy(home, r)
  const paid = upfront + points.reduce((s, p) => s + p.buyCostYear, 0)
  const back = points[points.length - 1].equity
  return { payment: firstMonth(home).total, upfront, interest: amortize(home, 0).totalInterest, incomeNeeded: incomeNeeded(home, income), paid, back, net: paid - back }
}
