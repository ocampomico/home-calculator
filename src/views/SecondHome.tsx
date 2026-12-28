import { useMemo } from 'react'
import { homeCost, type HomeOption } from '../engine/compareHomes'
import { useStore } from '../state'
import { Button, Card, Grid, Num, Pct, usd } from '../ui'

/** An optional second home next to the one on the page. */
export function SecondHome() {
  const { home, setHome, other, setOther, rent, income, pmiRate } = useStore()
  const first: HomeOption = { price: home.price, downPct: home.downPct, propertyTaxRate: home.propertyTaxRate, insurancePerYear: home.insurancePerYear, hoaPerMonth: home.hoaPerMonth }
  const costs = useMemo(() => (other ? [home, other].map((h) => homeCost({ ...home, pmiRate }, h, rent, income)) : null), [home, other, rent, income, pmiRate])

  if (!other || !costs) return <Button onClick={() => setOther(first)}>+ Compare with another home</Button>

  const [a, b] = costs
  const gap = b.net - a.net
  const years = `${rent.years} ${rent.years === 1 ? 'year' : 'years'}`
  const patch = (p: Partial<HomeOption>) => setOther({ ...other, ...p })
  const rows = [
    { label: 'Monthly payment', values: [a.payment, b.payment] },
    { label: 'Cash to buy', note: 'Down payment and closing costs', values: [a.upfront, b.upfront] },
    { label: 'Income needed', values: [a.incomeNeeded, b.incomeNeeded] },
    { label: 'Interest over the loan', values: [a.interest, b.interest] },
    { label: `Paid over ${years}`, note: 'Cash to buy, payments, and maintenance', values: [a.paid, b.paid] },
    { label: 'Back when you sell', note: 'After the loan and selling costs', values: [a.back, b.back] },
    { label: `Cost after ${years}`, values: [a.net, b.net] },
  ]

  return (
    <Card title="Second home">
      <Grid max={5}>
        <Num label="Second home price" prefix="$" value={other.price} onChange={(price) => patch({ price })} />
        <Pct label="Its down payment" value={other.downPct} onChange={(downPct) => patch({ downPct })} hint={usd(other.price * other.downPct)} />
        <Num label="Its HOA" prefix="$" suffix="/mo" value={other.hoaPerMonth} onChange={(hoaPerMonth) => patch({ hoaPerMonth })} />
        <Pct label="Its property tax rate" value={other.propertyTaxRate} onChange={(propertyTaxRate) => patch({ propertyTaxRate })} max={10} />
        <Num label="Its insurance" prefix="$" suffix="/yr" value={other.insurancePerYear} onChange={(insurancePerYear) => patch({ insurancePerYear })} />
      </Grid>

      <p className="mt-5 border-t border-line pt-5 text-lg font-semibold tracking-tight" aria-live="polite">
        {Math.abs(gap) < 1 ? 'Both cost the same so far. Change the second home to compare.' : `The ${gap > 0 ? 'first' : 'second'} home costs ${usd(Math.abs(gap))} less over ${years}`}
      </p>
      <table className="num mt-2 w-full text-right text-sm">
        <thead className="text-[13px] text-muted">
          <tr className="border-b border-line">
            <td />
            <th scope="col" className="py-2 pl-2 font-medium">
              First
            </th>
            <th scope="col" className="py-2 pl-2 font-medium">
              Second
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(({ label, note, values }, i) => (
            <tr key={label} className={i === rows.length - 1 ? 'font-semibold' : ''}>
              <th scope="row" className={`py-2 text-left ${i === rows.length - 1 ? '' : 'font-normal'}`}>
                {label}
                {note && <span className="block text-xs font-normal text-muted">{note}</span>}
              </th>
              {values.map((v, k) => (
                <td key={k} className="py-2 pl-2">
                  {usd(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted">Same loan rate and term for both. Years, appreciation, and maintenance come from Rent vs Buy. Income taxes are left out.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          onClick={() => {
            setHome(other)
            setOther(first)
          }}
        >
          Swap homes
        </Button>
        <Button variant="ghost" onClick={() => setOther(null)}>
          Remove second home
        </Button>
      </div>
    </Card>
  )
}
