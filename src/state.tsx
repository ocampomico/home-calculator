import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import places from './data/places.json'
import rates from './data/rates.json'
import type { Affordable, IncomeInputs } from './engine/afford'
import type { HomeOption } from './engine/compareHomes'
import { AUTO_HOME, fillInputs, fillRent, latestFigures, latestRate, type AutoField, type Place, type PlaceFigures } from './engine/latest'
import { loanAmount, type HomeInputs, type RentInputs } from './engine/mortgage'
import { PLAYBOOK_KEY, readPlaybook, type PlaybookNumbers } from './engine/playbook'
import type { RefiInputs } from './engine/refinance'
import type { FilingStatus, TaxInputs } from './engine/taxes'

export const DEFAULT_HOME: HomeInputs = {
  price: 0,
  downPct: 0.2,
  rate: 0.065,
  termYears: 30,
  propertyTaxRate: 0.012,
  prop13: true,
  insurancePerYear: 2_400,
  hoaPerMonth: 0,
  pmiRate: 0.005,
  extraPerMonth: 0,
  closingPct: 0.02,
}

export const DEFAULT_RENT: RentInputs = {
  // Follows the area median until one is typed.
  rentPerMonth: 0,
  rentersInsurancePerMonth: 20,
  rentGrowth: 0.03,
  appreciation: 0.035,
  investReturn: 0.07,
  maintenanceRate: 0.01,
  costGrowth: 0.03,
  sellingPct: 0.06,
  years: 10,
  upfrontInvest: { unit: 'share', value: 1 },
  monthlyInvest: { unit: 'share', value: 1 },
}

export const DEFAULT_INCOME: IncomeInputs = {
  incomePerYear: 0,
  debtPerMonth: 0,
  downCash: null,
  housingShare: 0.28,
  debtShare: 0.36,
}

export type TaxSettings = { on: boolean; status: FilingStatus; taxInvestments: boolean }
const DEFAULT_TAX: TaxSettings = { on: true, status: 'mfj', taxInvestments: true }

/** Null fields follow something else: the Mortgage tab's loan, the latest rate, and 3% of the loan. */
type SavedRefi = Omit<RefiInputs, 'balance' | 'newRate' | 'costs'> & { balance: number | null; newRate: number | null; costs: number | null }
const DEFAULT_REFI: SavedRefi = { balance: null, rate: 0, yearsLeft: 27, newRate: null, newTermYears: 30, costs: null, yearsStaying: 7 }
export const REFI_COST_SHARE = 0.03

export type NamedHome = HomeOption & { name: string }

const DEFAULT_PLACE: Place = { state: '', county: '', countyTax: null }

export const STATES = places.states as Record<string, PlaceFigures>
const figuresFor = (place: Place): PlaceFigures => STATES[place.state] ?? places.us

type Saved = {
  home: HomeInputs
  rent: RentInputs
  income: IncomeInputs
  place: Place
  tax: TaxSettings
  refi: SavedRefi
  /** The two homes being compared, or null until one is changed. */
  homes: [NamedHome, NamedHome] | null
  /** Fields the user typed in. The rest follow the published figures. */
  edited: AutoField[]
}
const KEY = 'home-calculator:inputs'
const AUTO: readonly AutoField[] = [...AUTO_HOME, 'incomePerYear', 'rentPerMonth']
/** Rent every first visit used to start with, whatever the home cost. */
const OLD_EXAMPLE_RENT = 3_800

const isHome = (h: unknown): h is NamedHome =>
  !!h && typeof h === 'object' && ['price', 'downPct', 'propertyTaxRate', 'insurancePerYear', 'hoaPerMonth'].every((k) => typeof (h as Record<string, unknown>)[k] === 'number') && typeof (h as NamedHome).name === 'string'

export function hydrate(raw: unknown): Saved {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<Saved>
  const home = { ...DEFAULT_HOME, ...s.home }
  // Older saves don't say what was typed. Anything that differs from the old example values was.
  const edited = Array.isArray(s.edited) ? s.edited.filter((f) => AUTO.includes(f)) : AUTO_HOME.filter((f) => home[f] !== DEFAULT_HOME[f])
  const rent = { ...DEFAULT_RENT, ...s.rent }
  if (rent.rentPerMonth !== 0 && rent.rentPerMonth !== OLD_EXAMPLE_RENT && !edited.includes('rentPerMonth')) edited.push('rentPerMonth')
  const income = { ...DEFAULT_INCOME, ...s.income }
  const place = s.place && s.place.state in STATES ? { ...DEFAULT_PLACE, ...s.place } : DEFAULT_PLACE
  // A first visit starts at the comfortable price for a typical income. After that it is the user's.
  if (typeof s.home?.price !== 'number') home.price = fillInputs(home, income, edited, latestFigures(home, place, figuresFor(place), rates)).comfortable.price
  return {
    home,
    rent,
    income,
    place,
    tax: { ...DEFAULT_TAX, ...s.tax },
    refi: { ...DEFAULT_REFI, ...s.refi },
    homes: Array.isArray(s.homes) && s.homes.length === 2 && s.homes.every(isHome) ? s.homes : null,
    edited,
  }
}

function load(): Saved {
  try {
    return hydrate(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    // Unreadable or blocked storage: start from defaults.
    return hydrate(null)
  }
}

type Store = Omit<Saved, 'edited' | 'refi' | 'homes'> & {
  /** What the tax rules need, or null when taxes are switched off. */
  taxInputs: TaxInputs | null
  setTax: (patch: Partial<TaxSettings>) => void
  /** The refinance inputs with every blank filled in. */
  refi: RefiInputs
  savedRefi: SavedRefi
  setRefi: (patch: Partial<SavedRefi>) => void
  homes: [NamedHome, NamedHome]
  setHomes: (homes: [NamedHome, NamedHome] | null) => void
  /** The PMI rate as typed, before it is cleared for 20% down. */
  pmiRate: number
  /** Take income, state, debt payments, and filing status from Finance Playbook. */
  usePlaybook: (p: PlaybookNumbers) => void
  /** Published figures for the chosen place and loan term. */
  latest: ReturnType<typeof latestFigures>
  figures: PlaceFigures
  /** The suggested price and the down payment that goes with it. */
  comfortable: Affordable
  /** Put the suggested price and its down payment in the Mortgage tab. */
  applyComfortable: () => void
  isEdited: (field: AutoField) => boolean
  /** Forget what was typed and go back to the published figure. */
  useLatest: (field: AutoField) => void
  /** Set the rate, property tax, and insurance to the US or the chosen state and county. */
  useAverages: (scope: 'us' | 'local') => void
  setHome: (patch: Partial<HomeInputs>) => void
  setRent: (patch: Partial<RentInputs>) => void
  setIncome: (patch: Partial<IncomeInputs>) => void
  setPlace: (place: Place) => void
  reset: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved))
    } catch {
      // Storage unavailable: inputs last for this session only.
    }
  }, [saved])

  const filled = useMemo(() => {
    const figures = figuresFor(saved.place)
    const latest = latestFigures(saved.home, saved.place, figures, rates)
    return { figures, latest, rent: fillRent(saved.rent, saved.edited, latest), ...fillInputs(saved.home, saved.income, saved.edited, latest) }
  }, [saved])

  const { home, income } = filled
  // Kept stable between renders so the slower calculations only rerun when a number changes.
  const taxInputs = useMemo(
    () => (saved.tax.on ? { incomePerYear: income.incomePerYear, status: saved.tax.status, state: saved.place.state, taxInvestments: saved.tax.taxInvestments } : null),
    [saved.tax, income.incomePerYear, saved.place.state],
  )
  const balance = saved.refi.balance ?? Math.round(loanAmount(home))
  const refi: RefiInputs = {
    ...saved.refi,
    balance,
    newRate: saved.refi.newRate ?? latestRate(saved.refi.newTermYears, rates),
    costs: saved.refi.costs ?? Math.round(balance * REFI_COST_SHARE),
  }
  const option = (name: string): NamedHome => ({
    name,
    price: home.price,
    downPct: home.downPct,
    propertyTaxRate: home.propertyTaxRate,
    insurancePerYear: home.insurancePerYear,
    hoaPerMonth: home.hoaPerMonth,
  })
  const homes = saved.homes ?? [option('Home A'), option('Home B')]

  const markEdited = (edited: AutoField[], patch: object) => [...new Set([...edited, ...AUTO.filter((f) => f in patch)])]

  const store: Store = {
    ...saved,
    ...filled,
    taxInputs,
    setTax: (patch) => setSaved((s) => ({ ...s, tax: { ...s.tax, ...patch } })),
    refi,
    savedRefi: saved.refi,
    setRefi: (patch) => setSaved((s) => ({ ...s, refi: { ...s.refi, ...patch } })),
    homes,
    setHomes: (next) => setSaved((s) => ({ ...s, homes: next })),
    pmiRate: saved.home.pmiRate,
    usePlaybook: (p) =>
      setSaved((s) => ({
        ...s,
        income: { ...s.income, incomePerYear: p.incomePerYear, debtPerMonth: Math.round(p.debtPerMonth) },
        edited: markEdited(s.edited, { incomePerYear: p.incomePerYear }),
        tax: { ...s.tax, status: p.status },
        place: p.state in STATES && p.state !== s.place.state ? { state: p.state, county: '', countyTax: null } : s.place,
      })),
    applyComfortable: () => {
      const { price, downPct } = filled.comfortable
      setSaved((s) => ({ ...s, home: { ...s.home, price, downPct: Math.round(downPct * 10_000) / 10_000 } }))
    },
    isEdited: (field) => saved.edited.includes(field),
    useLatest: (field) =>
      setSaved((s) => ({ ...s, edited: s.edited.filter((f) => f !== field), rent: field === 'rentPerMonth' ? { ...s.rent, rentPerMonth: 0 } : s.rent })),
    useAverages: (scope) =>
      setSaved((s) => {
        const edited = s.edited.filter((f) => f !== 'rate' && f !== 'propertyTaxRate' && f !== 'insurancePerYear')
        // Without a state the published figures already are the US ones, and staying unedited keeps them current.
        if (scope === 'local' || !s.place.state) return { ...s, edited }
        const { propertyTax, insurance } = places.us
        return { ...s, home: { ...s.home, propertyTaxRate: propertyTax, insurancePerYear: insurance }, edited: [...edited, 'propertyTaxRate', 'insurancePerYear'] }
      }),
    setHome: (patch) => setSaved((s) => ({ ...s, home: { ...s.home, ...patch }, edited: markEdited(s.edited, patch) })),
    setRent: (patch) => setSaved((s) => ({ ...s, rent: { ...s.rent, ...patch }, edited: markEdited(s.edited, patch) })),
    setIncome: (patch) => setSaved((s) => ({ ...s, income: { ...s.income, ...patch }, edited: markEdited(s.edited, patch) })),
    setPlace: (place) => setSaved((s) => ({ ...s, place })),
    reset: () => setSaved(hydrate(null)),
  }
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

/** Finance Playbook's numbers, if it has been used in this browser. */
export function playbookNumbers(): PlaybookNumbers | null {
  try {
    return readPlaybook(localStorage.getItem(PLAYBOOK_KEY))
  } catch {
    return null
  }
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
