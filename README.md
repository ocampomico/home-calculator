# Home Calculator

A mortgage, affordability, and rent-vs-buy calculator that runs in the browser. Live at https://www.ocampomico.com/tools/homecalculator/

![Home Calculator showing the What can I afford? tab](docs/screenshot.png)

Everything runs in the browser. Inputs are stored in `localStorage` only; nothing is sent to a server.

## Calculators

### What can I afford?

- Household income gives a comfortable home price. The full monthly payment (principal and interest, property tax, insurance, HOA, PMI) is capped at 28% of gross monthly income, and at 36% together with other debt payments. Whichever limit is lower sets the price, rounded down to the nearest $1,000. Both can be changed.
- The home being looked at has its own price, which only changes when you set it. It shows the monthly payment and the income it takes.
- Until you enter how much cash you have, the down payment is assumed to be 20% of the price. PMI is charged under 20% down, at 0.5% of the original loan per year by default, and drops off once the balance reaches 78% of the original price.
- A second home can be added next to the first, with the payment, cash to buy, income needed, and what each costs after selling. Income taxes are left out there.
- "Pay it off early" shows total interest, the payoff date, what extra principal saves, a balance chart, and a year-by-year table.

### Rent vs Buy

Asks for rent, home price, down payment, and years, and how much of the monthly difference gets invested. Buying and renting then sit side by side with the monthly cost, what is invested, what is left to spend, and the net worth, along with the rent where the winner changes. Everything else is under Assumptions. Both paths are simulated month by month over the years chosen (10 by default).

- Income taxes are counted on both sides and can be switched off: the tax an owner saves by deducting mortgage interest and property tax, and the tax on investment gains and the home sale.
- Lists the closest stay, appreciation, return, or mortgage rate that would change the answer.
- Buying costs: loan payment, PMI, property tax on the assessed value, insurance and HOA, and maintenance (1% of the home's value per year).
- Renting costs: rent (the area median, without utilities, until you type yours) and renter's insurance ($20 a month).
- Default growth rates: rent 3% a year, home value 3.5%, insurance and HOA 3%, investments 7%. Rent, property tax, and the fixed costs step up once a year; home value and investments grow monthly.
- Whichever side has cheaper housing that month can invest the difference, and the renter can invest the down payment and closing costs on day one. Two settings, in percent or dollars, control how much is invested. What is not invested counts as spent and is left out of net worth, and the total is shown under the answer.
- Net worth for buying is the home value minus the loan balance minus 6% selling costs, plus any investments. Net worth for renting is the investment balance. Both are after the tax due on selling, when taxes are on.
- Shows the break-even year and a year-by-year table. When renting is ahead, it says how much of the monthly savings has to be invested to stay ahead.
- Optional California Prop 13 cap: the assessed value grows at most 2% a year. It is on by default for California.

### Refinance

Whether a new rate earns back its closing costs (3% of the loan until you enter a quote), how soon, and the highest rate that still would. It counts the difference in what is still owed, so a longer loan gets no credit for only spreading the balance out.

### Filled-in figures

Mortgage rate, property tax by state and county, home insurance, rent, and median income come from public data. Each shows its source, can be typed over, and can be restored.

- The rate is the latest Freddie Mac weekly average: the 30 year rate for terms over 15 years, the 15 year rate otherwise.
- With no state picked, the US averages are used.
- California property tax uses the state's published county rates instead of Census figures. Census asks owners what they pay now, which Prop 13 keeps well below what a new buyer pays.

### Finance Playbook link

A button on the first tab fills in income, state, debt payments, and filing status from [Finance Playbook](https://github.com/ocampomico/finance-playbook) if it has been used in the same browser.

## Local development

Use Node 22, the same version CI and the site build use.

```sh
npm ci
npm run dev     # http://localhost:5173
npm run lint    # oxlint
npm test        # engine unit tests (vitest)
npm run build   # typecheck and production build into dist/
```

Production builds assume the app is served from `/tools/homecalculator/`. Set `BASE_PATH=/` to build for the site root.

`npm run build` first runs `scripts/update-rates.mjs`, which may update `src/data/rates.json`.

## Structure

- `src/engine/mortgage.ts`: pure calculation engine (payment, amortization, PMI, rent vs buy). No UI imports; covered by `mortgage.test.ts`.
- `src/engine/afford.ts`: home price from income, and income from home price. Covered by `afford.test.ts`.
- `src/engine/taxes.ts`: income tax saved by owning, and tax on gains. Covered by `taxes.test.ts`.
- `src/engine/flips.ts`, `compareHomes.ts`, `refinance.ts`, `playbook.ts`: the rent where both sides tie and what would change the answer, the second home, Refinance, and the Finance Playbook link. Covered by `tools.test.ts`.
- `src/engine/latest.ts`: decides which inputs use published figures and which use what was typed. Covered by `latest.test.ts`.
- `src/data/`: the published figures.
- `src/views/`: one file per tab, plus `Loan.tsx` and `SecondHome.tsx`, which are parts of the first.
- `src/state.tsx`: inputs, defaults, and persistence.

## Data updates

- `scripts/update-rates.mjs` saves the latest Freddie Mac mortgage rates to `src/data/rates.json`. It runs before every build and keeps the committed copy if the download fails.
- `scripts/update-places.mjs` rebuilds the state and county files from the Census Bureau, FHFA, and the California Board of Equalization. Run it by hand once a year.
- `src/data/incomeTax.json` holds the 2027 federal and state income tax tables, taken from Finance Playbook. Update both together each year.

## Deployment

This repo isn't deployed on its own. The site build for ocampomico.com (AWS Amplify, from the `portfolio` repo) runs `scripts/build-tools.sh`, which clones this repo, builds it, and copies the output into `/tools/homecalculator/`.

The CI workflow lints, tests, and builds every push and pull request. On merges to `main`, and every Thursday after Freddie Mac publishes new rates, it calls the Amplify webhook stored in the `AMPLIFY_WEBHOOK_URL` secret to start a site rebuild. If the secret isn't set, that step is skipped.

## Notes

Results are estimates for planning, not financial, tax, or legal advice. Rent vs buy uses 2027 tax rules, leaves out credits and state deductions for mortgage interest outside California, and taxes everything as if it were sold in one year.
