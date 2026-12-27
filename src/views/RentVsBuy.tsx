import { useDeferredValue, useMemo } from 'react'
import { Legend, LineChart, type Series } from '../chart'
import { leastToInvest, monthlySaved, portionOf, rentVsBuy, type Portion } from '../engine/mortgage'
import { findFlips, type Flip } from '../engine/flips'
import { HOME_EXCLUSION, TAX_TABLES_YEAR, type FilingStatus } from '../engine/taxes'
import { mismatch } from '../engine/latest'
import { RentField } from '../fields'
import { STATES, useStore } from '../state'
import { Card, Grid, Hero, Num, Pct, Select, Toggle, usd } from '../ui'

const SERIES: Series<'buyNetWorth' | 'rentNetWorth'>[] = [
  { key: 'buyNetWorth', label: 'Buy: home equity after selling costs, plus investments', color: 'var(--series-1)', width: 2.5 },
  { key: 'rentNetWorth', label: 'Rent: investments', color: 'var(--series-2)', width: 2.5 },
]

// On phones each row's label sits above its numbers. The roles keep it a table for screen readers.
const row = 'max-sm:grid max-sm:grid-cols-3'
const cell = 'py-2 text-right max-sm:first-of-type:text-left sm:pl-3'

function MoneyRow({ label, note, amount, invest }: { label: string; note: string; amount: number; invest: Portion }) {
  const invested = portionOf(amount, invest)
  return (
    <tr role="row" className={row}>
      <th scope="row" role="rowheader" className="py-2 text-left font-normal max-sm:col-span-3 max-sm:pb-0">
        {label}
        <span className="block text-xs text-muted">{note}</span>
      </th>
      <td role="cell" className={cell}>{usd(amount)}</td>
      <td role="cell" className={`${cell} font-medium`}>{usd(invested)}</td>
      <td role="cell" className={cell}>{usd(amount - invested)}</td>
    </tr>
  )
}

const UNITS: { unit: Portion['unit']; sign: string; name: string }[] = [
  { unit: 'share', sign: '%', name: 'percent' },
  { unit: 'dollars', sign: '$', name: 'dollars' },
]

/** An amount to invest, as a percent or in dollars. Switching keeps the amount the same. */
function PortionField({ label, total, value, onChange, suffix, when }: { label: string; total: number; value: Portion; onChange: (p: Portion) => void; suffix?: string; when: string }) {
  const amount = portionOf(total, value)
  const switchTo = (unit: Portion['unit']) => {
    if (unit === value.unit) return
    onChange(unit === 'dollars' ? { unit, value: Math.round(amount) } : { unit, value: total > 0 ? Math.round((amount / total) * 1000) / 1000 : 1 })
  }
  return (
    <div className="relative min-w-0">
      {value.unit === 'share' ? (
        <Pct label={label} value={value.value} onChange={(v) => onChange({ unit: 'share', value: v })} hint={`${usd(amount)}${suffix ? ' a month' : ''} ${when}`} />
      ) : (
        <Num
          label={label}
          prefix="$"
          suffix={suffix}
          value={value.value}
          onChange={(v) => onChange({ unit: 'dollars', value: v })}
          hint={value.value > total + 1 ? `Only ${usd(total)} is freed up ${when}, so that is what counts` : `${total > 0 ? Math.round((amount / total) * 100) : 0}% of the ${usd(total)} freed up ${when}`}
        />
      )}
      <div role="group" aria-label={`${label}, unit`} className="absolute -top-1 right-0 flex gap-0.5">
        {UNITS.map((u) => (
          <button
            key={u.unit}
            type="button"
            aria-label={u.name}
            aria-pressed={value.unit === u.unit}
            onClick={() => switchTo(u.unit)}
            className={`h-6 w-8 rounded-md text-[13px] ${value.unit === u.unit ? 'bg-accent-soft font-semibold text-ink' : 'text-muted hover:text-ink'}`}
          >
            {u.sign}
          </button>
        ))}
      </div>
    </div>
  )
}

const percent = (n: number) => `${+(n * 100).toFixed(1)}%`

const LEVERS: Record<Flip['id'], { label: string; show: (n: number) => string }> = {
  rent: { label: 'Rent', show: (n) => `${usd(n)} a month` },
  years: { label: 'Years before selling', show: (n) => `${n} ${n === 1 ? 'year' : 'years'}` },
  appreciation: { label: 'Home appreciation', show: (n) => `${percent(n)} a year` },
  investReturn: { label: 'Investment return', show: (n) => `${percent(n)} a year` },
  rate: { label: 'Mortgage rate', show: percent },
}

/** The closest change to each input that would hand the win to the other side. */
function FlipCard({ winner }: { winner: 'Buying' | 'Renting' }) {
  const { home, rent, taxInputs } = useStore()
  // Hundreds of runs, so typing stays ahead of it.
  const inputs = useDeferredValue(useMemo(() => ({ home, rent, taxInputs }), [home, rent, taxInputs]))
  const flips = useMemo(() => findFlips(inputs.home, inputs.rent, inputs.taxInputs), [inputs])
  const found = flips.filter((f) => f.at !== null)
  const stuck = flips.filter((f) => f.at === null)
  const loser = winner === 'Buying' ? 'renting' : 'buying'
  return (
    <Card title="What would change the answer?">
      {found.length > 0 && (
        <>
          <p className="mb-2 text-sm text-muted">Any one of these, on its own, would put {loser} ahead.</p>
          <dl className="num divide-y divide-line text-sm">
            {found.map((f) => (
              <div key={f.id} className="flex items-baseline justify-between gap-3 py-2">
                <dt>
                  {LEVERS[f.id].label}
                  <span className="block text-xs text-muted">Now {LEVERS[f.id].show(f.now)}</span>
                </dt>
                <dd className="text-right font-medium">
                  {f.id === 'years' ? '' : f.at! > f.now ? 'Above ' : 'Below '}
                  {LEVERS[f.id].show(f.at!)}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {stuck.length > 0 && (
        <p className={`text-sm text-muted ${found.length > 0 ? 'mt-3 border-t border-line pt-3' : ''}`}>
          {found.length > 0 ? 'No realistic change to ' : `${winner} stays ahead whatever you do to `}
          {new Intl.ListFormat('en-US', { type: 'disjunction' }).format(stuck.map((f) => LEVERS[f.id].label.toLowerCase()))}
          {found.length > 0 ? ' would change it alone.' : ' alone.'}
        </p>
      )}
    </Card>
  )
}

const STATUSES: { value: FilingStatus; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'mfj', label: 'Married filing jointly' },
  { value: 'hoh', label: 'Head of household' },
]

export function RentVsBuy({ goToMortgage }: { goToMortgage: () => void }) {
  const { home, setHome, rent, setRent, figures, income, place, tax, setTax, taxInputs, isEdited } = useStore()
  const res = useMemo(() => rentVsBuy(home, rent, taxInputs), [home, rent, taxInputs])
  const end = res.points.at(-1)!
  const gap = end.buyNetWorth - end.rentNetWorth
  const years = Math.round(rent.years)
  const odd = mismatch(rent.rentPerMonth, home.price)
  const first = monthlySaved(res.points[1])
  const latest = monthlySaved(end)
  const least = useMemo(() => (gap < 0 ? leastToInvest(home, rent, taxInputs) : 0), [gap, home, rent, taxInputs])
  const cheaper = (saved: number) => (saved >= 0 ? 'What renting saves you' : 'What owning saves you')
  const spent = [res.rentSpent > 0.5 && `${usd(res.rentSpent)} if you rent`, res.buySpent > 0.5 && `${usd(res.buySpent)} if you buy`].filter(Boolean).join(' and ')

  return (
    <div className="space-y-5">
      <Hero label={`After ${years} ${years === 1 ? 'year' : 'years'}`} live>
        <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {gap >= 0 ? 'Buying' : 'Renting'} puts you <span className="num">{usd(Math.abs(gap))}</span> ahead
        </p>
        <p className="mt-1 text-sm text-muted">
          {res.breakEvenYear === null
            ? `Renting stays ahead for all ${years} years.`
            : res.breakEvenYear === 1
              ? 'Buying is ahead from the first year.'
              : `Buying pulls ahead in year ${res.breakEvenYear}. Sell before that and renting would have been better.`}
        </p>
        <p className="mt-3 border-t border-line pt-3 text-sm">
          {odd
            ? `Check that these are similar homes: ${usd(rent.rentPerMonth)} a month is ${odd === 'rent' ? 'a lot' : 'very little'} for a ${usd(home.price)} home. If they aren't alike, the answer won't mean much.`
            : isEdited('rentPerMonth')
              ? `Compares ${usd(rent.rentPerMonth)} a month in rent with a ${usd(home.price)} home.`
              : `Compares the median rent for ${figures.name}, ${usd(rent.rentPerMonth)}, with a ${usd(home.price)} home. Enter what a similar home rents for, since most rentals are smaller.`}
        </p>
      </Hero>

      <FlipCard winner={gap >= 0 ? 'Buying' : 'Renting'} />

      <Card title="Money to invest or spend" aside="Whole household">
        <p className="mb-4 text-sm text-muted">What the cheaper choice frees up. Pick how much of it you would invest, and the rest is yours to spend.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <PortionField label="Upfront money to invest" total={res.upfront} value={rent.upfrontInvest} onChange={(upfrontInvest) => setRent({ upfrontInvest })} when="if you rent" />
          <PortionField
            label="Monthly money to invest"
            suffix="/mo"
            total={Math.abs(first)}
            value={rent.monthlyInvest}
            onChange={(monthlyInvest) => setRent({ monthlyInvest })}
            when={`in year 1 if you ${first >= 0 ? 'rent' : 'buy'}`}
          />
        </div>
        <table role="table" className="num mt-4 w-full text-sm max-sm:block">
          <thead role="rowgroup" className="text-xs text-muted max-sm:block">
            <tr role="row" className={`border-b border-line ${row}`}>
              <td role="cell" className="max-sm:hidden" />
              <th scope="col" role="columnheader" className={`${cell} font-medium`}>
                Freed up
              </th>
              <th scope="col" role="columnheader" className={`${cell} font-medium`}>
                Invest
              </th>
              <th scope="col" role="columnheader" className={`${cell} font-medium`}>
                Spend
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-line max-sm:block">
            <MoneyRow label="Now" note="Down payment and closing costs, if you rent" amount={res.upfront} invest={rent.upfrontInvest} />
            <MoneyRow label="Monthly, year 1" note={cheaper(first)} amount={Math.abs(first)} invest={rent.monthlyInvest} />
            {years > 1 && <MoneyRow label={`Monthly, year ${years}`} note={cheaper(latest)} amount={Math.abs(latest)} invest={rent.monthlyInvest} />}
          </tbody>
        </table>
        <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          {gap < 0 && (
            <p>
              <span className="font-medium">To stay ahead by renting: </span>
              {least > 0
                ? `invest at least ${rent.monthlyInvest.unit === 'dollars' ? `${usd(Math.ceil(least))} a month` : `${Math.ceil(least * 100)}% of the monthly money, about ${usd(least * Math.max(0, first))} a month in year 1`}. Below that, buying comes out ahead.`
                : 'keep the upfront money invested. It is enough by itself, and anything monthly is extra.'}{' '}
              A broad, low-cost index fund on automatic transfers is a common way to do it. Returns are not guaranteed.
            </p>
          )}
          {spent && (
            <p className="text-muted">
              Left to spend over {years} {years === 1 ? 'year' : 'years'}: {spent}. It is not part of net worth.
            </p>
          )}
          <p className="text-muted">Leave out 401(k), IRA, and other contributions you would make either way. They add the same to both sides.</p>
        </div>
      </Card>

      <Card
        title="Net worth by year"
        aside={
          <button type="button" onClick={goToMortgage} className="underline underline-offset-2 hover:text-ink">
            {usd(home.price)} home, {Math.round(home.downPct * 100)}% down, {(home.rate * 100).toFixed(2).replace(/\.?0+$/, '')}%
          </button>
        }
      >
        <Legend series={SERIES} />
        <LineChart
          points={res.points}
          series={SERIES}
          label={`Net worth if you buy versus rent, by year. After ${years} ${years === 1 ? 'year' : 'years'}, buying ends at ${usd(end.buyNetWorth)} and renting at ${usd(end.rentNetWorth)}. ${
            res.breakEvenYear === null ? 'Renting stays ahead the whole time.' : `Buying is ahead from year ${res.breakEvenYear}.`
          } Yearly figures are in the year by year table below.`}
        />
      </Card>

      <Card title="Renting">
        <Grid>
          <RentField />
          <Num label="Renters insurance" prefix="$" suffix="/mo" value={rent.rentersInsurancePerMonth} onChange={(rentersInsurancePerMonth) => setRent({ rentersInsurancePerMonth })} />
          <Pct label="Rent increase" value={rent.rentGrowth} onChange={(rentGrowth) => setRent({ rentGrowth })} max={20} hint="Per year" />
        </Grid>
      </Card>

      <Card title="Buying">
        <Grid>
          <Num label="Home price" prefix="$" value={home.price} onChange={(price) => setHome({ price })} hint="Same as on Mortgage" />
          <Pct label="Home appreciation" value={rent.appreciation} onChange={(appreciation) => setRent({ appreciation })} max={20} hint={`Per year. Past 30 years in ${figures.name}: ${(figures.growth * 100).toFixed(1)}%`} />
          <Pct label="Maintenance" value={rent.maintenanceRate} onChange={(maintenanceRate) => setRent({ maintenanceRate })} max={10} hint="Per year, of home value" />
          <Pct label="Closing costs" value={home.closingPct} onChange={(closingPct) => setHome({ closingPct })} max={10} hint={`${usd(home.price * home.closingPct)} at purchase`} />
          <Pct label="Selling costs" value={rent.sellingPct} onChange={(sellingPct) => setRent({ sellingPct })} max={15} hint="Agent fees, transfer tax" />
          <Pct label="Fixed cost increase" value={rent.costGrowth} onChange={(costGrowth) => setRent({ costGrowth })} max={20} hint="Insurance and HOA, per year" />
        </Grid>
        <div className="mt-3">
          <Toggle label="California Prop 13 (assessed value rises at most 2% a year)" checked={home.prop13} onChange={(prop13) => setHome({ prop13 })} />
        </div>
      </Card>

      <Card title="Investing and time">
        <Grid>
          <Pct label="Investment return" value={rent.investReturn} onChange={(investReturn) => setRent({ investReturn })} max={20} hint="Per year, for both sides" />
          <Num label="Years before selling" value={rent.years} onChange={(y) => setRent({ years: Math.max(1, Math.round(y)) })} max={40} />
        </Grid>
      </Card>

      <Card title="Income taxes" aside="Estimate">
        <Toggle label="Count income taxes on both sides" checked={tax.on} onChange={(on) => setTax({ on })} />
        {tax.on && (
          <>
            <div className="mt-3">
              <Grid>
                <Select<FilingStatus> label="Filing status" value={tax.status} options={STATUSES} onChange={(status) => setTax({ status })} hint={`${usd(income.incomePerYear)} household income, set on Affordability`} />
              </Grid>
            </div>
            <div className="mt-2">
              <Toggle label="Investments are in a taxable account, not a 401(k) or IRA" checked={tax.taxInvestments} onChange={(taxInvestments) => setTax({ taxInvestments })} />
            </div>
            <dl className="num mt-3 divide-y divide-line border-t border-line text-sm">
              {[
                ['Saved by owning, year 1', 'From deducting mortgage interest and property tax', res.points[1].taxSavedYear],
                [`Due if you sell in year ${years}`, `On home profit above ${usd(HOME_EXCLUSION[tax.status])}${tax.taxInvestments ? ' and any investment gains' : ''}`, end.buyExitTax],
                [`Due if you rented and cash out in year ${years}`, tax.taxInvestments ? 'On investment gains' : 'Nothing, since the account is not taxable', end.rentExitTax],
              ].map(([label, note, amount]) => (
                <div key={label as string} className="flex items-baseline justify-between gap-3 py-2">
                  <dt>
                    {label}
                    <span className="block text-xs text-muted">{note}</span>
                  </dt>
                  <dd className="font-medium">{usd(amount as number)}</dd>
                </div>
              ))}
            </dl>
            {res.points[1].taxSavedYear < 1 && <p className="mt-2 text-xs text-muted">Your interest and property tax don't add up to more than the standard deduction, so owning saves no income tax in year 1.</p>}
          </>
        )}
      </Card>

      <Card>
        <details>
          <summary className="flex cursor-pointer items-center justify-between text-[15px] font-semibold tracking-tight">
            Year by year
            <span className="text-[13px] font-normal text-muted">Show</span>
          </summary>
          {/* Focusable so the table can be scrolled with the keyboard on narrow screens. */}
          <div tabIndex={0} role="region" aria-label="Year by year" className="mt-4 overflow-x-auto">
            <table className="num w-full min-w-[34rem] text-right text-sm">
              <thead className="text-[13px] text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 text-left font-medium">Year</th>
                  <th className="py-2 font-medium">Cost to own</th>
                  <th className="py-2 font-medium">Cost to rent</th>
                  <th className="py-2 font-medium">Home value</th>
                  <th className="py-2 font-medium">Buy net worth</th>
                  <th className="py-2 font-medium">Rent net worth</th>
                </tr>
              </thead>
              <tbody>
                {res.points.slice(1).map((p) => (
                  <tr key={p.year} className="border-b border-line last:border-0">
                    <td className="py-1.5 text-left">{p.year}</td>
                    <td className="py-1.5">{usd(p.buyCostYear)}</td>
                    <td className="py-1.5">{usd(p.rentCostYear)}</td>
                    <td className="py-1.5">{usd(p.homeValue)}</td>
                    <td className={`py-1.5 ${p.buyNetWorth >= p.rentNetWorth ? 'font-semibold' : ''}`}>{usd(p.buyNetWorth)}</td>
                    <td className={`py-1.5 ${p.rentNetWorth > p.buyNetWorth ? 'font-semibold' : ''}`}>{usd(p.rentNetWorth)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      <Card title="How this is worked out">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>
            Each month, whoever has the cheaper housing invests {rent.monthlyInvest.unit === 'dollars' ? `up to ${usd(rent.monthlyInvest.value)}` : `${Math.round(rent.monthlyInvest.value * 100)}%`} of the difference and spends the rest.
          </li>
          <li>The renter invests {usd(portionOf(res.upfront, rent.upfrontInvest))} on day one. Buying takes {usd(res.upfront)} up front for the down payment and closing costs.</li>
          <li>Owning costs are principal and interest, property tax, insurance, HOA, PMI, and maintenance. Extra principal payments are left out here.</li>
          <li>Buy net worth assumes you sell at the end and pay selling costs.</li>
          {tax.on ? (
            <>
              <li>
                Taxes use {TAX_TABLES_YEAR} federal{place.state && ` and ${STATES[place.state].name}`} figures, rising with your fixed cost increase.{!place.state && ' Pick a state on Affordability to add its income tax.'} Interest counts on up to $750,000 of the loan. The federal
                deduction for state and property tax is capped at about $41,000 through 2029 and $10,000 from 2030, as the law stands.
              </li>
              <li>Selling is taxed as if everything is sold that year. Spreading investment sales over several years usually costs less.</li>
              <li>Only California's own rules for deducting mortgage interest are included. Other states that allow it would save an owner a little more.</li>
            </>
          ) : (
            <li>Income taxes are left out on both sides.</li>
          )}
        </ul>
      </Card>
    </div>
  )
}
