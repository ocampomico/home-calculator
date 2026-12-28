import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Legend, LineChart, type Series } from '../chart'
import { leastToInvest, monthlySaved, portionOf, rentVsBuy, type Portion, type RentBuyResult, type RentInputs } from '../engine/mortgage'
import { findFlips, tieRent, type Flip } from '../engine/flips'
import { HOME_EXCLUSION, TAX_TABLES_YEAR, taxableHomeGain, type FilingStatus } from '../engine/taxes'
import { mismatch } from '../engine/latest'
import { DownPaymentField, PriceField, RentField } from '../fields'
import { STATES, useStore } from '../state'
import { Card, Columns, Fold, Grid, Group, More, Num, Pct, Select, Toggle, usd, usdCompact } from '../ui'

const SERIES: Series<'buyNetWorth' | 'rentNetWorth'>[] = [
  { key: 'buyNetWorth', label: 'Buy: home equity after selling costs, plus investments', color: 'var(--series-1)', width: 2.5 },
  { key: 'rentNetWorth', label: 'Rent: investments', color: 'var(--series-2)', width: 2.5 },
]

const UNITS: { unit: Portion['unit']; sign: string; name: string }[] = [
  { unit: 'share', sign: '%', name: 'percent' },
  { unit: 'dollars', sign: '$', name: 'dollars' },
]

/** An amount to invest, as a percent or in dollars. Switching keeps the amount the same. */
function PortionField({ label, total, value, onChange, suffix }: { label: string; total: number; value: Portion; onChange: (p: Portion) => void; suffix?: string }) {
  const amount = portionOf(total, value)
  const switchTo = (unit: Portion['unit']) => {
    if (unit === value.unit) return
    onChange(unit === 'dollars' ? { unit, value: Math.round(amount) } : { unit, value: total > 0 ? Math.round((amount / total) * 1000) / 1000 : 1 })
  }
  return (
    <div className="relative min-w-0">
      {value.unit === 'share' ? (
        <Pct label={label} value={value.value} onChange={(v) => onChange({ unit: 'share', value: v })} hint={`${usd(amount)}${suffix ? ' a month' : ''}`} />
      ) : (
        <Num
          label={label}
          prefix="$"
          suffix={suffix}
          value={value.value}
          onChange={(v) => onChange({ unit: 'dollars', value: v })}
          hint={`${total > 0 ? Math.round((amount / total) * 100) : 0}% of ${usd(total)}`}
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
  years: { label: 'Years you stay', show: (n) => `${n} ${n === 1 ? 'year' : 'years'}` },
  appreciation: { label: 'Home appreciation', show: (n) => `${percent(n)} a year` },
  investReturn: { label: 'Investment return', show: (n) => `${percent(n)} a year` },
  rate: { label: 'Mortgage rate', show: percent },
}

function FlipRows({ flips }: { flips: Flip[] }) {
  return (
    <dl className="num divide-y divide-line text-sm">
      {flips.map(({ id, now, at }) => (
        <div key={id} className="flex items-baseline justify-between gap-3 py-2">
          <dt>
            {LEVERS[id].label}
            <span className="block text-xs text-muted">Now {LEVERS[id].show(now)}</span>
          </dt>
          <dd className={at === null ? 'text-muted' : 'font-medium'}>
            {at === null ? 'No change would' : `${id === 'years' ? '' : at > now ? 'Above ' : 'Below '}${LEVERS[id].show(at)}`}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const CLOSEST = 2

/** The closest changes that would hand the win to the other side. */
function FlipCard({ winner, rent }: { winner: Winner; rent: RentInputs }) {
  const { home, taxInputs } = useStore()
  // Hundreds of runs, so typing stays ahead of it.
  const inputs = useDeferredValue(useMemo(() => ({ home, rent, taxInputs }), [home, rent, taxInputs]))
  const flips = useMemo(() => findFlips(inputs.home, inputs.rent, inputs.taxInputs), [inputs])
  const loser = winner === 'Buying' ? 'renting' : 'buying'
  if (flips[0].at === null) return null
  return (
    <Card title={`What would put ${loser} ahead?`}>
      <FlipRows flips={flips.slice(0, CLOSEST)} />
      <More label="More">
        <FlipRows flips={flips.slice(CLOSEST)} />
      </More>
    </Card>
  )
}

type Winner = 'Buying' | 'Renting'

/** Dollars at or past the whole difference mean all of it, in later years too. */
const capped = (r: RentInputs, saved: number): RentInputs =>
  r.monthlyInvest.unit === 'dollars' && r.monthlyInvest.value >= Math.abs(saved) ? { ...r, monthlyInvest: { unit: 'share', value: 1 } } : r

const PICKS = [
  { value: 1, label: 'All of it' },
  { value: 0.5, label: 'Half' },
  { value: 0, label: 'None' },
]

const outcome = ({ points }: RentBuyResult) => {
  const end = points[points.length - 1]
  const gap = end.buyNetWorth - end.rentNetWorth
  return { winner: (gap >= 0 ? 'Buying' : 'Renting') as Winner, by: Math.abs(gap) }
}

/** How much of the monthly difference gets invested, with who wins for each quick pick. */
function InvestChoice({ saved }: { saved: number }) {
  const { home, rent, setRent, taxInputs } = useStore()
  const { unit, value } = rent.monthlyInvest
  const outcomes = useMemo(() => PICKS.map((p) => outcome(rentVsBuy(home, { ...rent, monthlyInvest: { unit: 'share', value: p.value } }, taxInputs))), [home, rent, taxInputs])
  const total = Math.abs(saved)
  const over = unit === 'dollars' ? value - total : 0
  const share = capped(rent, saved).monthlyInvest
  return (
    <div className="mt-5 border-t border-line pt-5">
      <p className="text-sm">
        {saved >= 0 ? 'Renting' : 'Buying'} costs <span className="num font-medium">{usd(total)} less</span> a month in year 1. How much of that would you invest?
      </p>
      <div className="mt-3 grid gap-3">
        <PortionField label="You invest" suffix="/mo" total={total} value={rent.monthlyInvest} onChange={(monthlyInvest) => setRent({ monthlyInvest })} />
        <div role="group" aria-label="Quick picks" className="grid grid-cols-3 gap-2">
          {PICKS.map((p, i) => {
            const on = share.unit === 'share' && share.value === p.value
            return (
              <button
                key={p.value}
                type="button"
                aria-pressed={on}
                onClick={() => setRent({ monthlyInvest: { unit: 'share', value: p.value } })}
                className={`rounded-lg border px-2 py-2 text-sm font-medium ${on ? 'border-accent bg-accent text-on-accent' : 'border-line hover:border-field'}`}
              >
                {p.label}
                <span className={`num mt-0.5 block text-xs font-normal ${on ? '' : 'text-muted'}`}>
                  {outcomes[i].winner} wins by {usdCompact(outcomes[i].by)}
                </span>
              </button>
            )
          })}
        </div>
        {over >= 1 && (
          <p role="status" className="text-sm">
            {usd(value)} is <span className="num font-medium">{usd(over)} more</span> than the difference, so all of it is invested.
          </p>
        )}
      </div>
    </div>
  )
}

/** Both choices side by side, so it is clear what the winner is and where the money goes. */
function Sides({ res, rent }: { res: RentBuyResult; rent: RentInputs }) {
  const [, one] = res.points
  const saved = monthlySaved(one)
  const invested = portionOf(Math.abs(saved), rent.monthlyInvest)
  const spare = Math.abs(saved) - invested
  const upfront = portionOf(res.upfront, rent.upfrontInvest)
  const rents = (n: number) => (saved >= 0 ? [0, n] : [n, 0])
  const rows: { label: string; note?: string; values: (number | string)[]; strong?: boolean }[] = [
    { label: 'Housing', note: 'A month, with upkeep and tax savings', values: [one.buyCostYear / 12, one.rentCostYear / 12] },
    { label: 'You invest', note: 'A month', values: rents(invested) },
    { label: 'Extra to spend', note: 'A month', values: rents(spare) },
    { label: 'Invested on day one', note: 'Down payment and closing costs', values: ['In the home', upfront] },
  ]
  return (
    <table className="num mt-5 w-full text-right text-sm">
      <thead>
        <tr className="border-b border-line text-[13px] text-muted">
          <th scope="col" className="py-2 text-left font-medium">
            In year 1
          </th>
          {['Buy', 'Rent'].map((side) => (
            <th key={side} scope="col" className="w-[27%] py-2 pl-2 font-medium">
              {side}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map(({ label, note, values }) => (
          <tr key={label}>
            <th scope="row" className="py-2 text-left font-normal">
              {label}
              {note && <span className="block text-xs text-muted">{note}</span>}
            </th>
            {values.map((v, i) => (
              <td key={i} className={`py-2 pl-2 ${typeof v === 'string' || v < 0.5 ? 'text-muted' : 'font-medium'}`}>
                {typeof v === 'string' ? v : usd(v)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** End net worth as two bars, in the same colors as the chart. */
function NetWorth({ res, years }: { res: RentBuyResult; years: number }) {
  const end = res.points[res.points.length - 1]
  const { winner } = outcome(res)
  const most = Math.max(end.buyNetWorth, end.rentNetWorth, 1)
  const bars = [
    { side: 'Buying' as const, label: 'Buy', value: end.buyNetWorth, color: 'var(--series-1)' },
    { side: 'Renting' as const, label: 'Rent', value: end.rentNetWorth, color: 'var(--series-2)' },
  ]
  return (
    <dl className="mt-5 space-y-3">
      {bars.map((b) => (
        <div key={b.side}>
          <div className="flex items-center gap-2">
            <dt className="text-sm font-medium">{b.label}</dt>
            {b.side === winner && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-on-accent">Winner</span>}
            <dd className="num ml-auto text-lg font-semibold tracking-tight">{usd(b.value)}</dd>
          </div>
          <div aria-hidden="true" className="mt-1 h-3 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.max(0, b.value / most) * 100}%`, background: b.color }} />
          </div>
        </div>
      ))}
      <p className="text-xs text-muted">
        Net worth after {years} {years === 1 ? 'year' : 'years'}, if you sell everything then
      </p>
    </dl>
  )
}

/** Where the winner flips as rent goes up, with a dot at the rent entered. */
function RentScale({ tie, rent, winner }: { tie: number | null; rent: number; winner: Winner }) {
  if (tie === null || tie < 1) return <p className="text-sm">With these choices, {winner.toLowerCase()} wins at any rent.</p>
  const at = (n: number) => `${Math.min(100, (n / (Math.max(tie, rent) * 1.35)) * 100)}%`
  return (
    <div>
      <p className="text-sm">
        Renting wins below <span className="num font-semibold">{usd(tie)}</span> a month in rent. Buying wins above it.
      </p>
      <div aria-hidden="true" className="relative mt-3 pb-6">
        <div className="flex h-2 gap-0.5">
          <div className="rounded-l-full" style={{ width: at(tie), background: 'var(--series-2)' }} />
          <div className="flex-1 rounded-r-full" style={{ background: 'var(--series-1)' }} />
        </div>
        <div className="absolute -top-1 size-4 -translate-x-1/2 rounded-full border-[3px] border-ink bg-card" style={{ left: at(rent) }} />
        <p className="num absolute top-4 text-xs whitespace-nowrap text-muted" style={{ left: `clamp(3rem, ${at(rent)}, 100% - 3rem)`, transform: 'translateX(-50%)' }}>
          Yours, {usd(rent)}
        </p>
      </div>
    </div>
  )
}

/** Keeps the answer on screen while the answer card itself is scrolled away. */
function AnswerBar({ target, children }: { target: RefObject<HTMLElement | null>; children: ReactNode }) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    if (!target.current) return
    const seen = new IntersectionObserver(([e]) => setAway(!e.isIntersecting))
    seen.observe(target.current)
    return () => seen.disconnect()
  }, [target])
  if (!away) return null
  return (
    <button
      type="button"
      onClick={() => target.current?.scrollIntoView({ block: 'center' })}
      className="num fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-10 min-h-10 -translate-x-1/2 rounded-full bg-accent px-4 text-sm font-medium whitespace-nowrap text-on-accent shadow-md lg:bottom-6"
    >
      {children}
    </button>
  )
}

const STATUSES: { value: FilingStatus; label: string }[] = [
  { value: 'single', label: 'Single' },
  { value: 'mfj', label: 'Married filing jointly' },
  { value: 'hoh', label: 'Head of household' },
]

export function RentVsBuy({ goToAfford }: { goToAfford: () => void }) {
  const { home, setHome, rent: entered, setRent, figures, income, place, tax, setTax, taxInputs, isEdited } = useStore()
  // The first year's difference doesn't depend on how much of it is invested.
  const first = useMemo(() => monthlySaved(rentVsBuy(home, { ...entered, years: 1 }, taxInputs).points[1]), [home, entered, taxInputs])
  const rent = useMemo(() => capped(entered, first), [entered, first])
  const answer = useRef<HTMLParagraphElement>(null)
  const res = useMemo(() => rentVsBuy(home, rent, taxInputs), [home, rent, taxInputs])
  const tie = useMemo(() => tieRent(home, rent, taxInputs), [home, rent, taxInputs])
  const end = res.points.at(-1)!
  const gap = end.buyNetWorth - end.rentNetWorth
  const { winner } = outcome(res)
  const years = Math.round(rent.years)
  const odd = mismatch(rent.rentPerMonth, home.price)
  const typed = isEdited('rentPerMonth')
  const latest = monthlySaved(end)
  const least = useMemo(() => (gap < 0 ? leastToInvest(home, rent, taxInputs) : 0), [gap, home, rent, taxInputs])
  const homeTaxed = (p: RentBuyResult['points'][number]) => p.year >= 2 && !!taxInputs && taxableHomeGain(taxInputs, home.price, p.homeValue * (1 - rent.sellingPct), p.year) > 0
  const taxedFrom = homeTaxed(end) ? res.points.find(homeTaxed)?.year : undefined
  const spent = [res.rentSpent > 0.5 && `${usd(res.rentSpent)} if you rent`, res.buySpent > 0.5 && `${usd(res.buySpent)} if you buy`].filter(Boolean).join(' and ')

  return (
    <div className="space-y-5">
      <Columns>
        <div>
          <div className="xl:sticky xl:top-8">
            <Card title="Your two choices">
              <Grid max={4}>
                <RentField />
                <PriceField />
                <DownPaymentField />
                <Num label="Years you'll stay" value={rent.years} onChange={(y) => setRent({ years: Math.max(1, Math.round(y)) })} max={40} hint="Before selling" />
              </Grid>
              <InvestChoice saved={first} />
            </Card>
          </div>
        </div>

        <div className="min-w-0 space-y-5">
          <Card>
            <p ref={answer} aria-live="polite" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {winner} wins by <span className="num">{usd(Math.abs(gap))}</span>
            </p>
            <p className="mt-1 text-sm text-muted">
              {usd(rent.rentPerMonth)} a month in rent{!typed && `, the median for ${figures.name},`} against a {usd(home.price)} home
            </p>
            <NetWorth res={res} years={years} />
            <div className="mt-5 border-t border-line pt-5">
              <RentScale tie={tie} rent={rent.rentPerMonth} winner={winner} />
            </div>
            <Sides res={res} rent={rent} />
            <ul className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm text-muted empty:hidden">
              {gap >= 0 && res.breakEvenYear !== null && res.breakEvenYear > 1 && <li>Buying pulls ahead in year {res.breakEvenYear}. Sell before that and renting would have won.</li>}
              {gap < 0 && least > 0 && first > 0 && (
                <li>Renting only wins if you invest at least {usd(rent.monthlyInvest.unit === 'dollars' ? Math.ceil(least) : least * first)} a month.</li>
              )}
              {first * latest < 0 && Math.abs(latest) >= 1 && (
                <li>
                  By year {years} it turns around: {latest >= 0 ? 'renting' : 'buying'} costs {usd(Math.abs(latest))} less a month.
                </li>
              )}
              {taxedFrom && (
                <li>
                  From year {taxedFrom}, the home's profit passes the {usd(HOME_EXCLUSION[tax.status])} you can keep tax-free, so selling later costs more in tax.
                </li>
              )}
              {spent && (
                <li>
                  Extra to spend over {years} {years === 1 ? 'year' : 'years'}: {spent}. It isn't counted in net worth.
                </li>
              )}
            </ul>
            {(odd || !typed) && (
              <p className="mt-4 border-t border-line pt-4 text-sm">
                {odd
                  ? `${usd(rent.rentPerMonth)} a month is ${odd === 'rent' ? 'a lot' : 'very little'} for a ${usd(home.price)} home. Compare two similar homes, or the answer won't mean much.`
                  : "Enter what a home like the one you'd buy rents for. Most rentals are smaller, so the median is on the low side."}
              </p>
            )}
          </Card>

          <Card title="Net worth by year">
            <Legend series={SERIES} />
            <LineChart
              points={res.points}
              series={SERIES}
              label={`Net worth if you buy versus rent, by year. After ${years} ${years === 1 ? 'year' : 'years'}, buying ends at ${usd(end.buyNetWorth)} and renting at ${usd(end.rentNetWorth)}. ${
                res.breakEvenYear === null ? 'Renting stays ahead the whole time.' : `Buying is ahead from year ${res.breakEvenYear}.`
              } Yearly figures are in the year by year table below.`}
            />
            <More label="Year by year">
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
            </More>
          </Card>

          <FlipCard winner={winner} rent={rent} />
        </div>
      </Columns>

      <AnswerBar target={answer}>
        {winner} wins by {usd(Math.abs(gap))}
      </AnswerBar>

      <Fold title="Assumptions" summary={`Home grows ${percent(rent.appreciation)}, investments ${percent(rent.investReturn)}, taxes ${tax.on ? 'on' : 'off'}`}>
        <Group title="Growth">
          <Grid>
            <Pct label="Home appreciation" value={rent.appreciation} onChange={(appreciation) => setRent({ appreciation })} max={20} hint={`Per year. Past 30 years in ${figures.name}: ${(figures.growth * 100).toFixed(1)}%`} />
            <Pct label="Investment return" value={rent.investReturn} onChange={(investReturn) => setRent({ investReturn })} max={20} hint="Per year, for both sides" />
            <Pct label="Rent increase" value={rent.rentGrowth} onChange={(rentGrowth) => setRent({ rentGrowth })} max={20} hint="Per year" />
            <Pct label="Fixed cost increase" value={rent.costGrowth} onChange={(costGrowth) => setRent({ costGrowth })} max={20} hint="Insurance and HOA, per year" />
          </Grid>
        </Group>
        <Group title="Costs">
          <Grid>
            <Pct label="Maintenance" value={rent.maintenanceRate} onChange={(maintenanceRate) => setRent({ maintenanceRate })} max={10} hint="Per year, of home value" />
            <Pct label="Closing costs" value={home.closingPct} onChange={(closingPct) => setHome({ closingPct })} max={10} hint={`${usd(home.price * home.closingPct)} at purchase`} />
            <Pct label="Selling costs" value={rent.sellingPct} onChange={(sellingPct) => setRent({ sellingPct })} max={15} hint="Agent fees, transfer tax" />
            <Num label="Renters insurance" prefix="$" suffix="/mo" value={rent.rentersInsurancePerMonth} onChange={(rentersInsurancePerMonth) => setRent({ rentersInsurancePerMonth })} />
          </Grid>
          <div className="mt-2">
            <Toggle label="California Prop 13 (assessed value rises at most 2% a year)" checked={home.prop13} onChange={(prop13) => setHome({ prop13 })} />
          </div>
          <p className="mt-1 text-sm text-muted">
            Mortgage rate, property tax, and insurance are set in{' '}
            <button type="button" onClick={goToAfford} className="underline underline-offset-2 hover:text-ink">
              What can I afford?
            </button>
          </p>
        </Group>
        <Group title="Down payment, if you rent">
          <Grid>
            <PortionField label="You invest" total={res.upfront} value={rent.upfrontInvest} onChange={(upfrontInvest) => setRent({ upfrontInvest })} />
          </Grid>
          <p className="mt-2 text-sm text-muted">Renting keeps {usd(res.upfront)} in your pocket on day one: the down payment and closing costs.</p>
        </Group>
        <Group title="Income taxes">
        <Toggle label="Count income taxes on both sides" checked={tax.on} onChange={(on) => setTax({ on })} />
        {tax.on && (
          <>
            <div className="mt-3">
              <Grid>
                <Select<FilingStatus> label="Filing status" value={tax.status} options={STATUSES} onChange={(status) => setTax({ status })} hint={`${usd(income.incomePerYear)} household income, set in What can I afford?`} />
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
        </Group>
      </Fold>

      <Fold title="How this works">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>Leave out 401(k), IRA, and other contributions you would make either way. They add the same to both sides.</li>
          <li>
            Each month, whoever has the cheaper housing invests {rent.monthlyInvest.unit === 'dollars' ? `up to ${usd(rent.monthlyInvest.value)}` : `${Math.round(rent.monthlyInvest.value * 100)}%`} of the difference and spends the rest.
          </li>
          <li>The renter invests {usd(portionOf(res.upfront, rent.upfrontInvest))} on day one. Buying takes {usd(res.upfront)} up front for the down payment and closing costs.</li>
          <li>Owning costs are principal and interest, property tax, insurance, HOA, PMI, and maintenance. Extra principal payments are left out here.</li>
          <li>Buy net worth assumes you sell at the end and pay selling costs.</li>
          {tax.on ? (
            <>
              <li>
                Taxes use {TAX_TABLES_YEAR} federal{place.state && ` and ${STATES[place.state].name}`} figures, rising with your fixed cost increase.{!place.state && ' Pick a state in What can I afford? to add its income tax.'} Interest counts on up to $750,000 of the loan. The federal
                deduction for state and property tax is capped at about $41,000 through 2029 and $10,000 from 2030, as the law stands.
              </li>
              <li>Selling is taxed as if everything is sold that year. Spreading investment sales over several years usually costs less.</li>
              <li>Only California's own rules for deducting mortgage interest are included. Other states that allow it would save an owner a little more.</li>
            </>
          ) : (
            <li>Income taxes are left out on both sides.</li>
          )}
        </ul>
      </Fold>
    </div>
  )
}
