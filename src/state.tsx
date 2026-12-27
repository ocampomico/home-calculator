import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import places from './data/places.json'
import rates from './data/rates.json'
import type { Affordable, IncomeInputs } from './engine/afford'
import { AUTO_HOME, fillInputs, latestFigures, type AutoField, type Place, type PlaceFigures } from './engine/latest'
import type { HomeInputs, RentInputs } from './engine/mortgage'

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
  rentPerMonth: 3_800,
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

const DEFAULT_PLACE: Place = { state: '', county: '', countyTax: null }

export const STATES = places.states as Record<string, PlaceFigures>
const figuresFor = (place: Place): PlaceFigures => STATES[place.state] ?? places.us

type Saved = {
  home: HomeInputs
  rent: RentInputs
  income: IncomeInputs
  place: Place
  /** Fields the user typed in. The rest follow the published figures. */
  edited: AutoField[]
}
const KEY = 'home-calculator:inputs'
const AUTO: readonly AutoField[] = [...AUTO_HOME, 'incomePerYear']

export function hydrate(raw: unknown): Saved {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<Saved>
  const home = { ...DEFAULT_HOME, ...s.home }
  // Older saves don't say what was typed. Anything that differs from the old example values was.
  const edited = Array.isArray(s.edited) ? s.edited.filter((f) => AUTO.includes(f)) : AUTO_HOME.filter((f) => home[f] !== DEFAULT_HOME[f])
  const income = { ...DEFAULT_INCOME, ...s.income }
  const place = s.place && s.place.state in STATES ? { ...DEFAULT_PLACE, ...s.place } : DEFAULT_PLACE
  // A first visit starts at the comfortable price for a typical income. After that it is the user's.
  if (typeof s.home?.price !== 'number') home.price = fillInputs(home, income, edited, latestFigures(home, place, figuresFor(place), rates)).comfortable.price
  return {
    home,
    rent: { ...DEFAULT_RENT, ...s.rent },
    income,
    place,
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

type Store = Omit<Saved, 'edited'> & {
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
    return { figures, latest, ...fillInputs(saved.home, saved.income, saved.edited, latest) }
  }, [saved])

  const markEdited = (edited: AutoField[], patch: object) => [...new Set([...edited, ...AUTO.filter((f) => f in patch)])]

  const store: Store = {
    ...saved,
    ...filled,
    applyComfortable: () => {
      const { price, downPct } = filled.comfortable
      setSaved((s) => ({ ...s, home: { ...s.home, price, downPct: Math.round(downPct * 10_000) / 10_000 } }))
    },
    isEdited: (field) => saved.edited.includes(field),
    useLatest: (field) => setSaved((s) => ({ ...s, edited: s.edited.filter((f) => f !== field) })),
    useAverages: (scope) =>
      setSaved((s) => {
        const edited = s.edited.filter((f) => f !== 'rate' && f !== 'propertyTaxRate' && f !== 'insurancePerYear')
        // Without a state the published figures already are the US ones, and staying unedited keeps them current.
        if (scope === 'local' || !s.place.state) return { ...s, edited }
        const { propertyTax, insurance } = places.us
        return { ...s, home: { ...s.home, propertyTaxRate: propertyTax, insurancePerYear: insurance }, edited: [...edited, 'propertyTaxRate', 'insurancePerYear'] }
      }),
    setHome: (patch) => setSaved((s) => ({ ...s, home: { ...s.home, ...patch }, edited: markEdited(s.edited, patch) })),
    setRent: (patch) => setSaved((s) => ({ ...s, rent: { ...s.rent, ...patch } })),
    setIncome: (patch) => setSaved((s) => ({ ...s, income: { ...s.income, ...patch }, edited: markEdited(s.edited, patch) })),
    setPlace: (place) => setSaved((s) => ({ ...s, place })),
    reset: () => setSaved(hydrate(null)),
  }
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
