# Home Calculator

A mortgage, affordability, and rent-vs-buy calculator.

Everything runs in the browser. Inputs are stored in `localStorage` only; nothing is sent to a server.

## Features

- **Affordability**: the first step. Household income gives a comfortable home price, which can be sent to the Mortgage tab. The price there only changes when the user sets it. The monthly payment is capped at 28% of gross income, and at 36% together with other debt payments; both limits can be changed.
- **Filled-in figures**: mortgage rate, property tax by state and county, home insurance, and median income come from public data. Each shows its source, can be typed over, and can be restored.
- **Mortgage**: monthly payment broken into principal and interest, property tax, insurance, HOA, and PMI. Shows when PMI drops off (78% of the original value), total interest, payoff date, and how much sooner extra principal payments finish the loan. Includes a balance chart and a year-by-year amortization table.
- **Rent vs Buy**: simulates both paths month by month over a chosen number of years. Whichever side has cheaper housing can invest the difference, and the renter can invest the down payment and closing costs. Two settings, in percent or dollars, control how much is invested, and a table shows what is left to spend. Shows net worth for each path, the break-even year, and a year-by-year table. When renting is ahead, it says how much of the monthly savings has to be invested to stay ahead. Has an optional California Prop 13 cap on assessed value growth. Income taxes can be switched on or off: deducting mortgage interest and property tax, and the tax on investment gains and the home sale. It also lists what rent, stay, appreciation, return, or rate would change the answer.
- **Compare homes**: two homes side by side, with the payment, cash to buy, income needed, and what each costs after selling.
- **Refinance**: whether a new rate earns back its closing costs, and how soon.
- **Finance Playbook link**: a button fills in income, state, debt payments, and filing status from [Finance Playbook](https://github.com/ocampomico/finance-playbook) if it has been used in the same browser.

## Develop

```sh
npm install
npm run dev     # http://localhost:5173
npm test        # engine unit tests
npm run build   # production build into dist/
```

Production builds assume the app is served from `/tools/homecalculator/`. Set `BASE_PATH=/` to build for the site root.

## Structure

- `src/engine/mortgage.ts`: pure calculation engine (payment, amortization, PMI, rent vs buy). No UI imports; covered by `mortgage.test.ts`.
- `src/engine/afford.ts`: home price from income, and income from home price. Covered by `afford.test.ts`.
- `src/engine/taxes.ts`: income tax saved by owning, and tax on gains. Covered by `taxes.test.ts`.
- `src/engine/flips.ts`, `compareHomes.ts`, `refinance.ts`, `playbook.ts`: the smaller features above. Covered by `tools.test.ts`.
- `src/engine/latest.ts`: decides which inputs use published figures and which use what was typed.
- `src/data/`: the published figures.
- `src/views/`: one file per tab.
- `src/state.tsx`: inputs, defaults, and persistence.

## Data updates

- `scripts/update-rates.mjs` saves the latest Freddie Mac mortgage rates to `src/data/rates.json`. It runs before every build and keeps the committed copy if the download fails. The CI workflow also redeploys the site every Thursday, after new rates come out.
- `scripts/update-places.mjs` rebuilds the state and county files from the Census Bureau, FHFA, and the California Board of Equalization. Run it by hand once a year.

- `src/data/incomeTax.json` holds the 2027 federal and state income tax tables, taken from Finance Playbook. Update both together each year.

California property tax uses the state's published county rates instead of Census figures. Census asks owners what they pay now, which Prop 13 keeps well below what a new buyer pays.

## Notes

Results are estimates for planning, not financial, tax, or legal advice. Rent vs buy uses 2027 tax rules, leaves out credits and state deductions for mortgage interest outside California, and taxes everything as if it were sold in one year. Compare homes leaves income taxes out.
