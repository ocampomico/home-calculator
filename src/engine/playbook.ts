import type { FilingStatus } from './taxes'

/** Where Finance Playbook keeps its data. Both tools share the site, so this browser can read it. */
export const PLAYBOOK_KEY = 'finance-playbook:v1'

export type PlaybookNumbers = {
  incomePerYear: number
  status: FilingStatus
  state: string
  debtPerMonth: number
  cash: number
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

/** Household numbers from a Finance Playbook save, or null when there is no income in it. */
export function readPlaybook(raw: string | null): PlaybookNumbers | null {
  try {
    const save = obj(JSON.parse(raw ?? 'null'))
    const profile = obj(save.profile)
    const foo = obj(save.foo)
    const own = num(profile.salary) + num(profile.bonusAnnual) + num(profile.rsuAnnual) + num(obj(profile.partner).salary)
    const incomePerYear = num(obj(save.compare).householdIncome) || own
    if (incomePerYear <= 0) return null
    const debts = Array.isArray(foo.debts) ? foo.debts.map(obj) : []
    return {
      incomePerYear,
      status: profile.filingStatus === 'mfj' || profile.filingStatus === 'hoh' ? profile.filingStatus : 'single',
      state: typeof profile.state === 'string' ? profile.state : '',
      // The home being priced replaces the current mortgage.
      debtPerMonth: debts.filter((d) => d.kind !== 'mortgage' && num(d.balance) > 0).reduce((s, d) => s + num(d.minPayment), 0),
      cash: num(foo.cash),
    }
  } catch {
    return null
  }
}
