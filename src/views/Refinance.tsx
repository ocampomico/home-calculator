import { useMemo } from 'react'
import rates from '../data/rates.json'
import { rateToPayOff, refinance } from '../engine/refinance'
import { useStore } from '../state'
import { Card, Columns, Fold, Grid, Hero, Num, Pct, Select, formatDate, usd } from '../ui'

const TERMS = ['30', '20', '15', '10'].map((t) => ({ value: t, label: `${t} years` }))
const percent = (n: number) => `${(n * 100).toFixed(2)}%`

function span(months: number) {
  const y = Math.floor(months / 12)
  const m = months % 12
  return [y && `${y} ${y === 1 ? 'year' : 'years'}`, m && `${m} ${m === 1 ? 'month' : 'months'}`].filter(Boolean).join(' and ')
}

export function Refinance() {
  const { refi, savedRefi, setRefi } = useStore()
  const r = useMemo(() => refinance(refi), [refi])
  const needed = useMemo(() => rateToPayOff(refi), [refi])
  const ready = refi.balance > 0 && refi.rate > 0 && refi.yearsLeft > 0
  const lower = r.oldPayment - r.newPayment
  const interestSaved = r.oldInterest - r.newInterest
  const years = `${refi.yearsStaying} ${refi.yearsStaying === 1 ? 'year' : 'years'}`

  return (
    <div className="space-y-5">
      <Columns>
        <div className="space-y-5">
          <Card title="Your loan now">
            <Grid>
              <Num
                label="Balance left"
                prefix="$"
                value={refi.balance}
                onChange={(balance) => setRefi({ balance })}
                hint={savedRefi.balance === null ? 'The loan in What can I afford? until you enter yours' : 'On your last statement'}
              />
              <Pct label="Current rate" value={refi.rate} onChange={(rate) => setRefi({ rate })} max={30} />
              <Num label="Years left" value={refi.yearsLeft} onChange={(yearsLeft) => setRefi({ yearsLeft })} max={40} />
            </Grid>
          </Card>

          <Card title="The new loan">
            <Grid>
              <Pct
                label="New rate"
                value={refi.newRate}
                onChange={(newRate) => setRefi({ newRate: newRate > 0 ? newRate : null })}
                max={30}
                hint={savedRefi.newRate === null ? `US average, ${formatDate(rates.asOf, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Clear for the latest average'}
              />
              <Select label="New term" value={String(refi.newTermYears)} options={TERMS} onChange={(t) => setRefi({ newTermYears: Number(t) })} />
              <Num
                label="Closing costs"
                prefix="$"
                value={refi.costs}
                onChange={(costs) => setRefi({ costs })}
                hint={savedRefi.costs === null ? '3% of the loan as a starting point. Use your quote' : 'Fees and points, paid in cash'}
              />
              <Num label="Years you will keep it" value={refi.yearsStaying} onChange={(y) => setRefi({ yearsStaying: Math.max(1, Math.round(y)) })} max={40} hint="Until you sell or refinance again" />
            </Grid>
          </Card>
        </div>

        <div className="space-y-5">
          <Hero label="Refinancing" live>
            {!ready ? (
              <p className="mt-2 text-sm text-muted">Enter your current rate to see if a new loan is worth it.</p>
            ) : (
              <>
                <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                  {r.breakEvenMonth === null ? 'Does not pay back its costs' : `Pays for itself in ${span(r.breakEvenMonth)}`}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {r.gain >= 0 ? `You come out ${usd(r.gain)} ahead` : `You end up ${usd(-r.gain)} behind`} if you keep the loan {years}.
                  {needed !== null && r.gain < 0 && ` It starts to pay at a rate of ${percent(needed)} or lower.`}
                  {needed !== null && r.gain >= 0 && ` Any rate up to ${percent(needed)} would still be worth it.`}
                </p>
              </>
            )}
          </Hero>

          {ready && (
            <Card title="Old loan and new loan">
              <table className="num w-full text-right text-sm">
                <thead className="text-[13px] text-muted">
                  <tr className="border-b border-line">
                    <td />
                    <th scope="col" className="py-2 pl-2 font-medium">
                      Now
                    </th>
                    <th scope="col" className="py-2 pl-2 font-medium">
                      New
                    </th>
                    <th scope="col" className="py-2 pl-2 font-medium">
                      You save
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[
                    ['Principal and interest, a month', r.oldPayment, r.newPayment, lower],
                    ['Interest left to pay', r.oldInterest, r.newInterest, interestSaved],
                  ].map(([label, now, next, saved]) => (
                    <tr key={label as string}>
                      <th scope="row" className="py-2 text-left font-normal">
                        {label}
                      </th>
                      <td className="py-2 pl-2">{usd(now as number)}</td>
                      <td className="py-2 pl-2">{usd(next as number)}</td>
                      <td className="py-2 pl-2 font-medium">{(saved as number) < 0 ? `−${usd(-(saved as number))}` : usd(saved as number)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {refi.newTermYears > refi.yearsLeft && (
                <p className="mt-3 text-sm text-muted">
                  Part of the lower payment comes from stretching {refi.yearsLeft} years into {refi.newTermYears}.{interestSaved < 0 && ' Over the whole loan you would pay more interest, unless you keep paying the old amount.'}
                </p>
              )}
            </Card>
          )}

          <Fold title="How this works">
            <p className="text-sm text-muted">
              The payback time counts the payments you save and any difference in what you still owe, so a longer loan gets no credit for only spreading the balance out. Taxes, insurance, and PMI are left out because they stay the same.
            </p>
          </Fold>
        </div>
      </Columns>
    </div>
  )
}
