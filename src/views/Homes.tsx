import { useMemo } from 'react'
import { homeCost, type HomeCost } from '../engine/compareHomes'
import { useStore, type NamedHome } from '../state'
import { Button, Card, Hero, Num, Pct, Text, usd } from '../ui'

const ROWS: { key: keyof HomeCost; label: (years: string) => string; note: string }[] = [
  { key: 'payment', label: () => 'Monthly payment', note: 'Loan, tax, insurance, HOA, and PMI' },
  { key: 'upfront', label: () => 'Cash to buy', note: 'Down payment and closing costs' },
  { key: 'incomeNeeded', label: () => 'Income needed', note: 'By the limits on Affordability' },
  { key: 'interest', label: () => 'Interest', note: 'Over the whole loan' },
  { key: 'paid', label: (y) => `Paid in ${y}`, note: 'Cash to buy, payments, and maintenance' },
  { key: 'back', label: () => 'Back when you sell', note: 'After the loan and selling costs' },
  { key: 'net', label: (y) => `Cost after ${y}`, note: 'Paid in, less what you get back' },
]

export function Homes({ goToMortgage }: { goToMortgage: () => void }) {
  const { home, setHome, homes, setHomes, rent, income, pmiRate } = useStore()
  const costs = useMemo(() => homes.map((h) => homeCost({ ...home, pmiRate }, h, rent, income)), [home, homes, rent, income, pmiRate])
  const years = `${rent.years} ${rent.years === 1 ? 'year' : 'years'}`
  const patch = (i: number, p: Partial<NamedHome>) => setHomes([i === 0 ? { ...homes[0], ...p } : homes[0], i === 1 ? { ...homes[1], ...p } : homes[1]])
  const name = (i: number) => homes[i].name.trim() || (i === 0 ? 'Home A' : 'Home B')
  const gap = costs[1].net - costs[0].net
  const cheaper = gap >= 0 ? 0 : 1
  const monthly = costs[1 - cheaper].payment - costs[cheaper].payment

  return (
    <div className="space-y-5">
      <Hero label={`After ${years}`} live>
        {Math.abs(gap) < 1 ? (
          <p className="mt-2 text-sm text-muted">Both start as the home on the Mortgage tab. Change either one to compare.</p>
        ) : (
          <>
            <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {name(cheaper)} costs you <span className="num">{usd(Math.abs(gap))}</span> less
            </p>
            <p className="mt-1 text-sm text-muted">
              {Math.abs(monthly) < 1 ? 'The monthly payments are the same.' : `Its payment is ${usd(Math.abs(monthly))} a month ${monthly > 0 ? 'lower' : 'higher'}.`}
            </p>
          </>
        )}
      </Hero>

      <div className="grid gap-5 sm:grid-cols-2">
        {homes.map((h, i) => (
          <Card key={i} title={name(i)}>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <Text label="Name" value={h.name} placeholder="Address or nickname" onChange={(n) => patch(i, { name: n })} />
              </div>
              <Num label="Price" prefix="$" value={h.price} onChange={(price) => patch(i, { price })} />
              <Pct label="Down payment" value={h.downPct} onChange={(downPct) => patch(i, { downPct })} hint={usd(h.price * h.downPct)} />
              <Pct label="Property tax rate" value={h.propertyTaxRate} onChange={(propertyTaxRate) => patch(i, { propertyTaxRate })} max={10} />
              <Num label="Home insurance" prefix="$" suffix="/yr" value={h.insurancePerYear} onChange={(insurancePerYear) => patch(i, { insurancePerYear })} />
              <Num label="HOA" prefix="$" suffix="/mo" value={h.hoaPerMonth} onChange={(hoaPerMonth) => patch(i, { hoaPerMonth })} />
            </div>
            <div className="mt-4">
              <Button
                onClick={() => {
                  const { price, downPct, propertyTaxRate, insurancePerYear, hoaPerMonth } = h
                  setHome({ price, downPct, propertyTaxRate, insurancePerYear, hoaPerMonth })
                  goToMortgage()
                }}
              >
                Use in Mortgage
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Card title="Side by side">
        <table className="num w-full text-right text-sm">
          <thead className="text-[13px] text-muted">
            <tr className="border-b border-line">
              <td />
              {[0, 1].map((i) => (
                <th key={i} scope="col" className="py-2 pl-2 font-medium wrap-anywhere">
                  {name(i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ROWS.map(({ key, label, note }) => (
              <tr key={key} className={key === 'net' ? 'font-semibold' : ''}>
                <th scope="row" className={`py-2 text-left ${key === 'net' ? '' : 'font-normal'}`}>
                  {label(years)}
                  <span className="block text-xs font-normal text-muted">{note}</span>
                </th>
                {costs.map((c, i) => (
                  <td key={i} className="py-2 pl-2">
                    {usd(c[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">
          Both use the {(home.rate * 100).toFixed(2)}% rate and {home.termYears} year term from Mortgage, and the {years}, {(rent.appreciation * 100).toFixed(1)}% appreciation, maintenance, and selling costs from Rent vs Buy. Income taxes are left out.
        </p>
      </Card>
    </div>
  )
}
