import { useEffect, useState, type ReactNode } from 'react'
import places from './data/places.json'
import rates from './data/rates.json'
import type { AutoField } from './engine/latest'
import { playbookNumbers, STATES, useStore } from './state'
import { Button, Num, Pct, Select, formatDate, usd } from './ui'

const RATE_DATE = formatDate(rates.asOf, { month: 'short', day: 'numeric', year: 'numeric' })
const percent = (n: number) => `${+(n * 100).toFixed(3)}%`

/** Where a filled-in number came from, or a way back to it once it has been typed over. */
function Source({ field, latest, usAverage, children }: { field: AutoField; latest: string; usAverage?: boolean; children: ReactNode }) {
  const { isEdited, useLatest: restore } = useStore()
  if (!isEdited(field)) return children
  return (
    <>
      {usAverage && 'US figure. '}
      <button type="button" onClick={() => restore(field)} className="text-left underline underline-offset-2 hover:text-ink">
        Use {latest}
      </button>
    </>
  )
}

export function RateField() {
  const { home, setHome, latest } = useStore()
  return (
    <Pct
      label="Interest rate"
      value={home.rate}
      onChange={(rate) => setHome({ rate })}
      max={30}
      hint={
        <Source field="rate" latest={`the latest, ${percent(latest.rate)}`}>
          US average, {RATE_DATE}
        </Source>
      }
    />
  )
}

export function PropertyTaxField() {
  const { home, setHome, latest, place, figures } = useStore()
  return (
    <Pct
      label="Property tax rate"
      value={home.propertyTaxRate}
      onChange={(propertyTaxRate) => setHome({ propertyTaxRate })}
      max={10}
      hint={
        <Source field="propertyTaxRate" usAverage={home.propertyTaxRate === places.us.propertyTax} latest={`the local rate, ${percent(latest.propertyTaxRate)}`}>
          Typical for {place.county || figures.name}, per year
        </Source>
      }
    />
  )
}

export function InsuranceField() {
  const { home, setHome, latest, figures } = useStore()
  return (
    <Num
      label="Home insurance"
      prefix="$"
      suffix="/yr"
      value={home.insurancePerYear}
      onChange={(insurancePerYear) => setHome({ insurancePerYear })}
      hint={
        <Source field="insurancePerYear" usAverage={home.insurancePerYear === places.us.insurance} latest={`the median, ${usd(latest.insurancePerYear)}`}>
          Median for {figures.name}
        </Source>
      }
    />
  )
}

export function RentField() {
  const { rent, setRent, latest, figures } = useStore()
  return (
    <Num
      label="Rent"
      prefix="$"
      suffix="/mo"
      value={rent.rentPerMonth}
      onChange={(rentPerMonth) => setRent({ rentPerMonth })}
      hint={
        <Source field="rentPerMonth" latest={`the median, ${usd(latest.rentPerMonth)}`}>
          Median for {figures.name}, without utilities
        </Source>
      }
    />
  )
}

/** The home price, against what the household's income supports. */
export function PriceField() {
  const { home, setHome, comfortable, isEdited } = useStore()
  const over = home.price - comfortable.price
  const whose = isEdited('incomePerYear') ? 'your' : 'a typical'
  return (
    <Num
      label="Home price"
      prefix="$"
      value={home.price}
      onChange={(price) => setHome({ price })}
      hint={comfortable.price <= 0 ? undefined : over > 0 ? `${usd(over)} above ${whose} comfortable price` : `Within ${whose} comfortable price`}
    />
  )
}

export function DownPaymentField() {
  const { home, setHome } = useStore()
  return <Pct label="Down payment" value={home.downPct} onChange={(downPct) => setHome({ downPct })} hint={usd(home.price * home.downPct)} />
}

const TERMS = ['30', '20', '15', '10'].map((t) => ({ value: t, label: `${t} years` }))

export function TermField() {
  const { home, setHome } = useStore()
  return <Select label="Loan term" value={String(home.termYears)} options={TERMS} onChange={(t) => setHome({ termYears: Number(t) })} />
}

export function DownCashField() {
  const { home, income, setIncome, comfortable } = useStore()
  const down = comfortable.price * comfortable.downPct
  const closing = usd(comfortable.price * home.closingPct)
  return (
    <Num
      label="Cash for a down payment"
      prefix="$"
      value={income.downCash ?? Math.round(down)}
      onChange={(downCash) => setIncome({ downCash })}
      hint={
        income.downCash === null ? (
          `20% of the price until you enter yours. Closing costs, about ${closing}, are extra`
        ) : (
          <>
            {comfortable.price > 0 && `${+(comfortable.downPct * 100).toFixed(1)}% of the price. Closing costs, about ${closing}, are extra. `}
            <button type="button" onClick={() => setIncome({ downCash: null })} className="text-left underline underline-offset-2 hover:text-ink">
              Use 20% instead
            </button>
          </>
        )
      }
    />
  )
}

export function IncomeField() {
  const { income, setIncome, latest, figures } = useStore()
  return (
    <Num
      label="Household income"
      prefix="$"
      suffix="/yr"
      value={income.incomePerYear}
      onChange={(incomePerYear) => setIncome({ incomePerYear })}
      hint={
        <Source field="incomePerYear" latest={`the median, ${usd(latest.incomePerYear)}`}>
          Median for {figures.name}. Enter yours, before tax
        </Source>
      }
    />
  )
}

/** Copies the household's numbers from Finance Playbook. Hidden unless it has some. */
export function PlaybookButton() {
  const { income, setIncome, usePlaybook: fill } = useStore()
  const [found] = useState(playbookNumbers)
  const [done, setDone] = useState(false)
  if (!found) return null
  const cashLeft = found.cash > 0 && income.downCash !== found.cash
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button
        onClick={() => {
          fill(found)
          setDone(true)
        }}
      >
        Use my Finance Playbook numbers
      </Button>
      <p className="text-xs text-muted" role="status">
        {done ? (
          <>
            Filled in {usd(found.incomePerYear)} of income{found.state in STATES && `, ${STATES[found.state].name}`}
            {found.debtPerMonth > 0 && `, ${usd(found.debtPerMonth)} a month of debt`}.
            {cashLeft && (
              <>
                {' '}
                Your {usd(found.cash)} in cash is left out, since some of it may be your emergency fund.{' '}
                <button type="button" onClick={() => setIncome({ downCash: found.cash })} className="underline underline-offset-2 hover:text-ink">
                  Use it for the down payment
                </button>
              </>
            )}
          </>
        ) : (
          `Income, state, debt payments, and filing status. Nothing leaves this browser.`
        )}
      </p>
    </div>
  )
}

/** Replaces the rate, property tax, and insurance in one go. */
export function AverageButtons() {
  const { place, figures, useAverages: fill } = useStore()
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button onClick={() => fill('us')}>Use national averages</Button>
      {place.state && <Button onClick={() => fill('local')}>Use {place.county || figures.name} averages</Button>}
      <p className="text-xs text-muted">Sets the interest rate, property tax, and insurance.</p>
    </div>
  )
}

type Counties = Record<string, [string, number][]>

export function PlaceFields() {
  const { place, setPlace } = useStore()
  const [counties, setCounties] = useState<Counties | null>(null)

  // About 85 KB, so it only loads once a state is picked.
  useEffect(() => {
    if (!place.state || counties) return
    let live = true
    import('./data/counties.json').then((m) => live && setCounties(m.default as unknown as Counties)).catch(() => {})
    return () => {
      live = false
    }
  }, [place.state, counties])

  // A yearly data update can change the rate saved with the county.
  const list = counties?.[place.state] ?? []
  const current = list.find(([name]) => name === place.county)?.[1]
  useEffect(() => {
    if (current !== undefined && current !== place.countyTax) setPlace({ ...place, countyTax: current })
  }, [current, place, setPlace])

  return (
    <>
      <Select
        label="State"
        value={place.state}
        onChange={(state) => setPlace({ state, county: '', countyTax: null })}
        options={[{ value: '', label: 'US average' }, ...Object.entries(STATES).map(([value, s]) => ({ value, label: s.name }))]}
      />
      {place.state && (
        <Select
          label="County"
          value={place.county}
          onChange={(county) => setPlace({ ...place, county, countyTax: list.find(([name]) => name === county)?.[1] ?? null })}
          options={[
            { value: '', label: 'Any county' },
            // Keeps the saved county showing until the list has loaded
            ...(place.county && !list.length ? [{ value: place.county, label: place.county }] : []),
            ...list.map(([name]) => ({ value: name, label: name })),
          ]}
        />
      )}
    </>
  )
}

/** States where a sale resets the taxable value, so long-time owners pull the survey's rate down. */
const RESETS_ON_SALE = ['FL', 'MI', 'SC']

export function Sources() {
  const { place } = useStore()
  const link = (href: string, text: string) => (
    <a className="underline underline-offset-2 hover:text-ink" href={href} target="_blank" rel="noreferrer">
      {text}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
      <li>
        Interest rate: {link('https://www.freddiemac.com/pmms', 'Freddie Mac weekly survey')}, {RATE_DATE}. {rates.fixed30}% for 30 years and {rates.fixed15}% for 15. The 20 and 10 year terms use the closer one. Your own quote depends on credit, down payment, and points.
      </li>
      <li>
        Property tax:{' '}
        {place.state === 'CA' ? (
          <>
            {link('https://www.boe.ca.gov/dataportal/', 'California Board of Equalization')}, {places.californiaTaxYear} average rate on assessed value, which starts at the price you pay.
          </>
        ) : (
          <>
            {link('https://www.census.gov/programs-surveys/acs', 'Census American Community Survey')}, median tax over median home value. States use {places.surveyYear}, counties {places.countySurvey}.
            {RESETS_ON_SALE.includes(place.state) && ' A sale here resets the taxable value, so a new buyer often pays more than this. Check with the county.'}
          </>
        )}
      </li>
      <li>Home insurance, rent, and household income: Census medians, {places.surveyYear}. Insurance for a pricier home, or one in a fire or flood zone, can cost much more.</li>
      <li>
        Past home price growth: {link('https://www.fhfa.gov/data/hpi', 'FHFA House Price Index')}, 30 years through {places.growthThrough}.
      </li>
      <li>PMI, closing costs, and maintenance have no official local figure. Those are starting points to replace with your own quotes.</li>
    </ul>
  )
}
