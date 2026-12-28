import { incomeNeeded } from '../engine/afford'
import { AverageButtons, DownCashField, DownPaymentField, IncomeField, InsuranceField, PlaceFields, PlaybookButton, PriceField, PropertyTaxField, RateField, Sources, TermField } from '../fields'
import { useStore } from '../state'
import { Button, Card, Columns, Fold, Grid, Group, Hero, Num, Pct, usd } from '../ui'
import { LoanDetails, Payment } from './Loan'
import { SecondHome } from './SecondHome'

const share = (n: number) => `${+(n * 100).toFixed(2)}%`

export function Afford() {
  const { home, setHome, income, setIncome, comfortable, applyComfortable, isEdited, pmiRate } = useStore()
  const { price, downPct, payment, maxPayment, limitedBy } = comfortable
  const needed = incomeNeeded(home, income)
  const using = home.price === price && Math.abs(home.downPct - downPct) < 0.0001

  return (
    <div className="space-y-5">
      <Card title="About you">
        <Grid max={5}>
          <IncomeField />
          <PlaceFields />
          <Num label="Other debt payments" prefix="$" suffix="/mo" value={income.debtPerMonth} onChange={(debtPerMonth) => setIncome({ debtPerMonth })} hint="Cars, student loans, card minimums" />
          <DownCashField />
        </Grid>
        <PlaybookButton />
      </Card>

      <Hero label="Comfortable home price" live>
        {price > 0 ? (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="num mt-1 text-4xl font-semibold tracking-tight">{usd(price)}</p>
              <p className="mt-1 text-sm text-muted">
                {isEdited('incomePerYear') ? '' : 'For a typical income. '}
                {usd(price * downPct)} down, about {usd(payment)} a month
              </p>
            </div>
            {!using && (
              <Button variant="primary" onClick={applyComfortable}>
                Use this price
              </Button>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">
            {income.incomePerYear <= 0
              ? 'Enter your household income to see a price.'
              : maxPayment <= 0
                ? 'Your other debt payments already use up the share of income set in Assumptions.'
                : 'With these numbers there is nothing left for a loan payment.'}
          </p>
        )}
      </Hero>

      <Columns>
        <Card title="Your home">
          <Grid max={4}>
            <PriceField />
            <DownPaymentField />
            <TermField />
            <Num label="HOA" prefix="$" suffix="/mo" value={home.hoaPerMonth} onChange={(hoaPerMonth) => setHome({ hoaPerMonth })} />
          </Grid>
        </Card>

        <Card>
          <Payment />
          {needed > 0 && (
            <p className="mt-4 text-sm text-muted">
              Comfortable on {usd(needed)} a year or more.
              {isEdited('incomePerYear') && (income.incomePerYear >= needed ? ' Your income covers it.' : ` That is ${usd(needed - income.incomePerYear)} more than you make.`)}
            </p>
          )}
        </Card>
      </Columns>

      <SecondHome />

      <LoanDetails />

      <Fold title="Assumptions" summary={`${share(home.rate)} rate, ${share(home.propertyTaxRate)} property tax, ${usd(home.insurancePerYear)} insurance`}>
        <Group title="Rate and local costs">
          <Grid>
            <RateField />
            <PropertyTaxField />
            <InsuranceField />
            <Pct
              label="PMI rate"
              value={home.downPct >= 0.2 ? 0 : pmiRate}
              onChange={(rate) => setHome({ pmiRate: rate })}
              max={5}
              disabled={home.downPct >= 0.2}
              hint={home.downPct < 0.2 ? 'Per year, of the loan' : 'None with 20% or more down'}
            />
            <Pct label="Closing costs" value={home.closingPct} onChange={(closingPct) => setHome({ closingPct })} max={10} hint={`${usd(home.price * home.closingPct)} at purchase`} />
          </Grid>
          <AverageButtons />
        </Group>
        <Group title="What counts as comfortable">
          <Grid>
            <Pct label="House payment" value={income.housingShare} onChange={(housingShare) => setIncome({ housingShare })} hint="At most, of income before tax" />
            <Pct label="House and other debt" value={income.debtShare} onChange={(debtShare) => setIncome({ debtShare })} hint="At most, of income before tax" />
          </Grid>
          <p className="mt-3 text-sm text-muted">
            28% and 36% are a common guideline.
            {price > 0 && ` Right now the ${share(limitedBy === 'housing' ? income.housingShare : income.debtShare)} limit sets your price, at ${usd(maxPayment)} a month.`}
          </p>
        </Group>
      </Fold>

      <Fold title="How this works, and sources">
        <ul className="mb-4 list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>Your income sets the monthly payment, and that sets the loan. A bigger down payment raises the price because it is added on top of the loan.</li>
          <li>Maintenance, utilities, and closing costs are not in the payment, so leave room for them.</li>
          <li>This is a price you can live with, not what a lender might approve.</li>
        </ul>
        <Sources />
      </Fold>
    </div>
  )
}
