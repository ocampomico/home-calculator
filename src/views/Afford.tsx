import { incomeNeeded } from '../engine/afford'
import { AverageButtons, DownCashField, IncomeField, InsuranceField, PlaceFields, PlaybookButton, PropertyTaxField, RateField, Sources } from '../fields'
import { useStore } from '../state'
import { Button, Card, Grid, Hero, Num, Pct, usd } from '../ui'

const share = (n: number) => `${+(n * 100).toFixed(1)}%`

export function Afford({ goToMortgage }: { goToMortgage: () => void }) {
  const { home, setHome, income, setIncome, comfortable, applyComfortable, isEdited } = useStore()
  const { price, downPct, payment, maxPayment, limitedBy } = comfortable
  const needed = incomeNeeded(home, income)
  const fits = income.incomePerYear >= needed

  return (
    <div className="space-y-5">
      <Card title="Your household">
        <Grid>
          <IncomeField />
          <PlaceFields />
          <Num label="Other debt payments" prefix="$" suffix="/mo" value={income.debtPerMonth} onChange={(debtPerMonth) => setIncome({ debtPerMonth })} hint="Cars, student loans, card minimums" />
          <DownCashField />
        </Grid>
        <PlaybookButton />
      </Card>

      <Hero label="Comfortable home price" live>
        {price > 0 ? (
          <>
            <p className="num mt-1 text-4xl font-semibold tracking-tight">{usd(price)}</p>
            <p className="mt-1 text-sm text-muted">
              {(price / income.incomePerYear).toFixed(1)} times {isEdited('incomePerYear') ? 'your' : 'the median household'} income, with {usd(price * downPct)} down and about {usd(payment)} a month
            </p>
            <div className="mt-4">
              <Button
                variant="primary"
                onClick={() => {
                  applyComfortable()
                  goToMortgage()
                }}
              >
                Use this price in Mortgage
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">
            {income.incomePerYear <= 0
              ? 'Enter your household income to see a price.'
              : maxPayment <= 0
                ? 'Your other debt payments already use up the share of income set below.'
                : 'With these numbers there is nothing left for a loan payment.'}
          </p>
        )}
      </Hero>

      <Card title="Local costs">
        <Grid>
          <RateField />
          <PropertyTaxField />
          <InsuranceField />
          <Num label="HOA" prefix="$" suffix="/mo" value={home.hoaPerMonth} onChange={(hoaPerMonth) => setHome({ hoaPerMonth })} />
        </Grid>
        <AverageButtons />
        <p className="mt-4 text-xs text-muted">Filled in for you from public data. Type over any of them if you have a real quote. The Mortgage tab uses the same numbers.</p>
      </Card>

      <Card title="What counts as comfortable">
        <Grid>
          <Pct label="House payment" value={income.housingShare} onChange={(housingShare) => setIncome({ housingShare })} hint="At most, of income before tax" />
          <Pct label="House and other debt" value={income.debtShare} onChange={(debtShare) => setIncome({ debtShare })} hint="At most, of income before tax" />
        </Grid>
        <p className="mt-4 text-sm text-muted">
          28% and 36% are a common guideline. Lower them if you want more room for saving, childcare, or travel.
          {price > 0 &&
            (limitedBy === 'housing'
              ? ` Right now the ${share(income.housingShare)} house payment limit sets your price: ${usd(maxPayment)} a month.`
              : ` Right now the ${share(income.debtShare)} limit sets your price: after ${usd(income.debtPerMonth)} of other debt, ${usd(maxPayment)} a month is left for the house.`)}
        </p>
      </Card>

      {home.price !== price && home.price > 0 && needed > 0 && (
        <Card title={`Income for the ${usd(home.price)} home in Mortgage`}>
          <p className="num text-2xl font-semibold tracking-tight">{usd(needed)}</p>
          <p className="mt-1 text-sm text-muted">
            A year before tax, by the same limits.{' '}
            {isEdited('incomePerYear') && (fits ? 'Your income covers it.' : `That is ${usd(needed - income.incomePerYear)} more than your household makes.`)}
          </p>
        </Card>
      )}

      <Card title="How this is worked out">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>The payment includes principal and interest, property tax, insurance, HOA, and PMI if you put less than 20% down.</li>
          <li>Your income sets the monthly payment, and that sets the loan. A bigger down payment raises the price because it is added on top of the loan.</li>
          <li>Maintenance, utilities, and closing costs are not included, so leave room for them.</li>
          <li>This is a price you can live with, not what a lender might approve. Lenders also look at credit, savings, and job history.</li>
        </ul>
      </Card>

      <Card title="Where the numbers come from">
        <Sources />
      </Card>
    </div>
  )
}
