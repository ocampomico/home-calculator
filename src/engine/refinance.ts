import { monthlyPI } from './mortgage'

export type RefiInputs = {
  balance: number
  rate: number
  yearsLeft: number
  newRate: number
  newTermYears: number
  /** Fees for the new loan, paid in cash. */
  costs: number
  /** How long the owner expects to keep the home or the loan. */
  yearsStaying: number
}

export type RefiResult = {
  oldPayment: number
  newPayment: number
  /** First month refinancing is ahead, counting costs and what is still owed. Null if it never is. */
  breakEvenMonth: number | null
  /** Ahead by this much after the years staying: payments saved plus the difference in what is owed, less costs. */
  gain: number
  oldInterest: number
  newInterest: number
}

/** Balance left after `month` payments. */
function balanceAfter(loan: number, rate: number, payment: number, month: number, months: number): number {
  if (month >= months) return 0
  const r = rate / 12
  if (r === 0) return Math.max(0, loan - payment * month)
  const growth = (1 + r) ** month
  return Math.max(0, loan * growth - (payment * (growth - 1)) / r)
}

export function refinance(i: RefiInputs): RefiResult {
  const oldMonths = Math.round(i.yearsLeft * 12)
  const newMonths = Math.round(i.newTermYears * 12)
  const oldPayment = monthlyPI(i.balance, i.rate, i.yearsLeft)
  const newPayment = monthlyPI(i.balance, i.newRate, i.newTermYears)
  // A longer new loan lowers the payment by stretching it, so what is still owed counts too.
  const position = (m: number) =>
    oldPayment * Math.min(m, oldMonths) -
    newPayment * Math.min(m, newMonths) +
    balanceAfter(i.balance, i.rate, oldPayment, m, oldMonths) -
    balanceAfter(i.balance, i.newRate, newPayment, m, newMonths) -
    i.costs

  const last = Math.max(oldMonths, newMonths)
  let breakEvenMonth: number | null = null
  for (let m = 1; m <= last && breakEvenMonth === null; m++) if (position(m) >= 0) breakEvenMonth = m

  return {
    oldPayment,
    newPayment,
    breakEvenMonth,
    gain: position(Math.round(i.yearsStaying * 12)),
    oldInterest: oldPayment * oldMonths - i.balance,
    newInterest: newPayment * newMonths - i.balance,
  }
}

/** Highest new rate that still earns back the costs within the years staying, or null if none does. */
export function rateToPayOff(i: RefiInputs): number | null {
  const pays = (newRate: number) => refinance({ ...i, newRate }).gain >= 0
  if (i.balance <= 0 || !pays(0)) return null
  let low = 0
  let high = Math.max(i.rate, 0.0001)
  for (let k = 0; k < 40; k++) {
    const mid = (low + high) / 2
    if (pays(mid)) low = mid
    else high = mid
  }
  return low
}
