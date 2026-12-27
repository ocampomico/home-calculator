import { affordable, type IncomeInputs } from './afford'
import type { HomeInputs, RentInputs } from './mortgage'

/** Inputs filled in from published figures until they are typed over. */
export const AUTO_HOME = ['rate', 'propertyTaxRate', 'insurancePerYear', 'prop13'] as const
export type AutoField = (typeof AUTO_HOME)[number] | 'incomePerYear' | 'rentPerMonth'

export type Rates = { asOf: string; fixed30: number; fixed15: number }
export type PlaceFigures = { name: string; propertyTax: number; insurance: number; income: number; rent: number; growth: number }

export type Place = {
  /** Two-letter code, or empty for the whole country. */
  state: string
  county: string
  /** The county's property tax rate, or null to use the state's. */
  countyTax: number | null
}

/** Freddie Mac surveys 30 and 15 year loans. The other terms take the closer of the two. */
export const latestRate = (termYears: number, rates: Rates) => (termYears > 15 ? rates.fixed30 : rates.fixed15) / 100

export function latestFigures(home: HomeInputs, place: Place, figures: PlaceFigures, rates: Rates) {
  return {
    rate: latestRate(home.termYears, rates),
    propertyTaxRate: place.countyTax ?? figures.propertyTax,
    insurancePerYear: figures.insurance,
    prop13: place.state === 'CA',
    incomePerYear: figures.income,
    rentPerMonth: figures.rent,
  }
}

/** Inputs as the calculators see them: what was typed, with the published figures everywhere else. */
export function fillInputs(home: HomeInputs, income: IncomeInputs, edited: readonly AutoField[], latest: ReturnType<typeof latestFigures>) {
  const pick = <K extends keyof typeof latest>(key: K, typed: (typeof latest)[K]) => (edited.includes(key) ? typed : latest[key])
  const filledIncome: IncomeInputs = { ...income, incomePerYear: pick('incomePerYear', income.incomePerYear) }
  const filled: HomeInputs = {
    ...home,
    rate: pick('rate', home.rate),
    propertyTaxRate: pick('propertyTaxRate', home.propertyTaxRate),
    insurancePerYear: pick('insurancePerYear', home.insurancePerYear),
    prop13: pick('prop13', home.prop13),
    // Lenders don't ask for PMI from 20% down. The typed rate comes back below that.
    pmiRate: home.downPct >= 0.2 ? 0 : home.pmiRate,
  }
  // Only a suggestion. The home price itself never moves unless the user sets it.
  // It has its own down payment, so it starts from the typed PMI rate.
  return { income: filledIncome, home: filled, comfortable: affordable({ ...filled, pmiRate: home.pmiRate }, filledIncome) }
}

export const fillRent = (rent: RentInputs, edited: readonly AutoField[], latest: ReturnType<typeof latestFigures>): RentInputs =>
  edited.includes('rentPerMonth') ? rent : { ...rent, rentPerMonth: latest.rentPerMonth }

/** Flags a year's rent above 10% or below 2.5% of the price, a loose range past which the two homes are probably not alike. */
export function mismatch(rentPerMonth: number, price: number): 'rent' | 'price' | null {
  if (price <= 0 || rentPerMonth <= 0) return null
  const share = (rentPerMonth * 12) / price
  return share > 0.1 ? 'rent' : share < 0.025 ? 'price' : null
}
