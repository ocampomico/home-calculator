import { useMemo } from 'react'
import { Legend, LineChart, type Series } from '../chart'
import { leastToInvest, monthlySaved, portionOf, rentVsBuy, type Portion } from '../engine/mortgage'
import { useStore } from '../state'
import { Card, Grid, Hero, Num, Pct, Toggle, usd } from '../ui'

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

export function RentVsBuy({ goToMortgage }: { goToMortgage: () => void }) {
  const { home, setHome, rent, setRent, figures } = useStore()
  const res = useMemo(() => rentVsBuy(home, rent), [home, rent])
  const end = res.points.at(-1)!
  const gap = end.buyNetWorth - end.rentNetWorth
  const years = Math.round(rent.years)
  const first = monthlySaved(res.points[1])
  const latest = monthlySaved(end)
  const least = useMemo(() => (gap < 0 ? leastToInvest(home, rent) : 0), [gap, home, rent])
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
      </Hero>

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
          <Num label="Rent" prefix="$" suffix="/mo" value={rent.rentPerMonth} onChange={(rentPerMonth) => setRent({ rentPerMonth })} hint={`Median for ${figures.name}: ${usd(figures.rent)}`} />
          <Num label="Renters insurance" prefix="$" suffix="/mo" value={rent.rentersInsurancePerMonth} onChange={(rentersInsurancePerMonth) => setRent({ rentersInsurancePerMonth })} />
          <Pct label="Rent increase" value={rent.rentGrowth} onChange={(rentGrowth) => setRent({ rentGrowth })} max={20} hint="Per year" />
        </Grid>
      </Card>

      <Card title="Buying">
        <Grid>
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
          <li>Investments are treated alike whether they sit in a 401(k), an IRA, or a brokerage account.</li>
          <li>Owning costs are principal and interest, property tax, insurance, HOA, PMI, and maintenance. Extra principal payments are left out here.</li>
          <li>Buy net worth assumes you sell at the end and pay selling costs.</li>
          <li>
            Income taxes are ignored on both sides: no mortgage interest deduction, and no capital gains tax on the investments or the home sale.
          </li>
        </ul>
      </Card>
    </div>
  )
}
