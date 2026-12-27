# Home Calculator

A mortgage, affordability, and rent-vs-buy calculator that runs in the browser. Live at https://www.ocampomico.com/tools/homecalculator/

![Home Calculator showing the Affordability tab with the default inputs](docs/screenshot.png)

Everything runs in the browser. Inputs are stored in `localStorage` only; nothing is sent to a server.

## Calculators

### Affordability

The first step. Household income gives a comfortable home price, which can be sent to the Mortgage tab. The price there only changes when you set it.

- The full monthly payment (principal and interest, property tax, insurance, HOA, PMI) is capped at 28% of gross monthly income, and at 36% together with other debt payments. Whichever limit is lower sets the price. Both percentages can be changed.
- The price is solved directly from that payment and rounded down to the nearest $1,000, so the payment stays inside the limit.
- Until you enter how much cash you have, the down payment is assumed to be 20% of the price. With a cash amount, PMI is added once the cash drops below 20%.
- Closing costs (2% of the price by default) are shown as extra cash needed, not taken out of the down payment.
- It can also work backwards: the income needed for the home price set in the Mortgage tab.

### Mortgage

- Fixed-rate loan with a 30, 20, 15, or 10 year term. Defaults: 20% down, 2% closing costs, no HOA, no extra principal.
- The monthly payment is broken into principal and interest, property tax (price times the tax rate), insurance, HOA, and PMI.
- PMI is charged only when the down payment is under 20%, at 0.5% of the original loan per year by default. It drops off once the balance reaches 78% of the original price, and the tab shows when that happens.
- Shows total interest, the payoff date, and how much sooner extra principal payments finish the loan. Includes a balance chart and a year-by-year amortization table.

### Rent vs Buy

Simulates both paths month by month over a chosen number of years (10 by default).

- Income taxes are counted on both sides and can be switched off: the tax an owner saves by deducting mortgage interest and property tax, and the tax on investment gains and the home sale.
- Lists the closest rent, stay, appreciation, return, or mortgage rate that would change the answer.
- Buying costs: loan payment, PMI, property tax on the assessed value, insurance and HOA, and maintenance (1% of the home's value per year).
- Renting costs: rent ($3,800 a month by default, with the area median shown as a hint) and renter's insurance ($20 a month).
- Default growth rates: rent 3% a year, home value 3.5%, insurance and HOA 3%, investments 7%. Rent, property tax, and the fixed costs step up once a year; home value and investments grow monthly.
- Whichever side has cheaper housing that month can invest the difference, and the renter can invest the down payment and closing costs on day one. Two settings, in percent or dollars, control how much is invested. What is not invested counts as spent and is left out of net worth, and a table shows how much that is.
- Net worth for buying is the home value minus the loan balance minus 6% selling costs, plus any investments. Net worth for renting is the investment balance. Both are after the tax due on selling, when taxes are on.
- Shows the break-even year and a year-by-year table. When renting is ahead, it says how much of the monthly savings has to be invested to stay ahead.
- Optional California Prop 13 cap: the assessed value grows at most 2% a year. It is on by default for California.

### Compare homes

Two homes side by side, with the payment, cash to buy, income needed, and what each costs after selling. Loan terms come from the Mortgage tab, and growth and selling costs from Rent vs Buy. Income taxes are left out.

### Refinance

Whether a new rate earns back its closing costs (3% of the loan until you enter a quote), how soon, and the highest rate that still would. It counts the difference in what is still owed, so a longer loan gets no credit for only spreading the balance out.

### Filled-in figures

Mortgage rate, property tax by state and county, home insurance, and median income come from public data. Each shows its source, can be typed over, and can be restored.

- The rate is the latest Freddie Mac weekly average: the 30 year rate for terms over 15 years, the 15 year rate otherwise.
- With no state picked, the US averages are used.
- California property tax uses the state's published county rates instead of Census figures. Census asks owners what they pay now, which Prop 13 keeps well below what a new buyer pays.

### Finance Playbook link

A button on Affordability fills in income, state, debt payments, and filing status from [Finance Playbook](https://github.com/ocampomico/finance-playbook) if it has been used in the same browser.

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
- `src/engine/flips.ts`, `compareHomes.ts`, `refinance.ts`, `playbook.ts`: what would change the answer, Compare homes, Refinance, and the Finance Playbook link. Covered by `tools.test.ts`.
- `src/engine/latest.ts`: decides which inputs use published figures and which use what was typed. Covered by `latest.test.ts`.
- `src/data/`: the published figures.
- `src/views/`: one file per tab.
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
