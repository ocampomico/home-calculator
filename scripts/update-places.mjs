// Rebuilds src/data/places.json and src/data/counties.json from public data. Run by hand once a
// year, after changing the years below: node scripts/update-places.mjs
import { writeFileSync } from 'node:fs'

const ACS1 = 2025 // one-year survey, for states
const ACS5 = 2024 // five-year survey, for counties
const CENSUS = 'https://www2.census.gov/programs-surveys/acs/summary_file'

async function text(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

/** Census table as GEO_ID -> column -> number. Missing and suppressed values are left out. */
async function table(year, span, id) {
  const [head, ...rows] = (await text(`${CENSUS}/${year}/table-based-SF/data/${span}YRData/acsdt${span}y${year}-${id}.dat`)).trim().split('\n')
  const cols = head.trim().split('|')
  const out = new Map()
  for (const row of rows) {
    if (!/^0[145]00000US/.test(row)) continue
    const cells = row.trim().split('|')
    out.set(cells[0], Object.fromEntries(cols.map((c, i) => [c, Number(cells[i])]).filter(([, v]) => v >= 0)))
  }
  return out
}

const round = (n, digits) => Number(n.toFixed(digits))

/** Median tax over median value. Census caps both, and a capped figure would give a wrong rate. */
function taxRate(tax, value) {
  const t = tax?.B25103_E001
  const v = value?.B25077_E001
  if (!t || !v || t > 10_000 || v > 2_000_000) return null
  return round(t / v, 5)
}

// Yearly premium brackets for owners with a mortgage, columns 3 to 14 of B25141.
const PREMIUMS = [0, 100, 300, 500, 800, 1000, 1500, 2000, 2500, 3000, 3500, 4000]
function medianPremium(row) {
  const counts = PREMIUMS.map((_, i) => row[`B25141_E${String(i + 3).padStart(3, '0')}`] ?? 0)
  const half = counts.reduce((a, b) => a + b, 0) / 2
  let below = 0
  for (const [i, n] of counts.entries()) {
    if (below + n >= half) {
      if (i === PREMIUMS.length - 1) return PREMIUMS[i]
      return Math.round((PREMIUMS[i] + ((half - below) / n) * (PREMIUMS[i + 1] - PREMIUMS[i])) / 10) * 10
    }
    below += n
  }
  return null
}

/** Average yearly growth of the FHFA index over the last 30 years. */
function growth(csv) {
  const index = new Map()
  for (const line of csv.trim().split('\n')) {
    const [area, year, quarter, value] = line.trim().split(',')
    if (Number(value)) index.set(`${area} ${year} ${quarter}`, Number(value))
  }
  const [, year, quarter] = [...index.keys()].at(-1).split(' ')
  return { asOf: `${year} Q${quarter}`, of: (area) => round((index.get(`${area} ${year} ${quarter}`) / index.get(`${area} ${year - 30} ${quarter}`)) ** (1 / 30) - 1, 4) }
}

const FHFA = 'https://www.fhfa.gov/hpi/download/quarterly_datasets'
const [tax1, value1, rent1, income1, premium1, tax5, value5, geo, hpiState, hpiUs, boe] = await Promise.all([
  table(ACS1, 1, 'b25103'),
  table(ACS1, 1, 'b25077'),
  table(ACS1, 1, 'b25058'),
  table(ACS1, 1, 'b19013'),
  table(ACS1, 1, 'b25141'),
  table(ACS5, 5, 'b25103'),
  table(ACS5, 5, 'b25077'),
  text(`${CENSUS}/${ACS5}/table-based-SF/documentation/Geos${ACS5}5YR.txt`),
  text(`${FHFA}/hpi_at_state.csv`),
  text(`${FHFA}/hpi_at_us_and_census.csv`),
  text('https://www.boe.ca.gov/DataPortal/api/odata/Property_Tax_Allocations?$orderby=AssessmentYearFrom%20desc&$top=70'),
])

// Census asks owners what they pay, and Prop 13 keeps that low for people who bought long ago. A
// buyer pays the full rate on the price, which the state publishes per county.
const levies = JSON.parse(boe).value
const levyYear = levies[0].AssessmentYearFrom
const california = levies.filter((r) => r.AssessmentYearFrom === levyYear && r.AverageTaxRate > 0)
const caTotals = california.filter((r) => !/total|state/i.test(r.County))
const caRate = caTotals.reduce((s, r) => s + r.TotalPropertyTaxAllocationsandLevies, 0) / caTotals.reduce((s, r) => s + r.NetTaxableAssessedValue, 0)

const geoRows = geo.split('\n').map((l) => l.split('|'))
const col = Object.fromEntries(geoRows[0].map((c, i) => [c.trim(), i]))
const stateGrowth = growth(hpiState)
const place = (id, area) => ({
  propertyTax: taxRate(tax1.get(id), value1.get(id)),
  insurance: medianPremium(premium1.get(id)),
  income: income1.get(id).B19013_E001,
  rent: rent1.get(id).B25058_E001, // without utilities, which owners pay too
  growth: area,
})

const states = {}
const counties = {}
for (const r of geoRows) {
  if (r[col.COMPONENT] !== '00') continue
  const id = r[col.GEO_ID]
  const code = r[col.STUSAB]
  if (code === 'PR') continue
  if (r[col.SUMLEVEL] === '040') states[code] = { name: r[col.NAME], ...place(id, stateGrowth.of(code)) }
  if (r[col.SUMLEVEL] === '050') {
    const rate = taxRate(tax5.get(id), value5.get(id))
    if (rate !== null && code !== 'CA') (counties[code] ??= []).push([r[col.NAME].split(',')[0], rate])
  }
}
states.CA.propertyTax = round(caRate, 5)
counties.CA = caTotals.map((r) => [`${r.County} County`, round(r.AverageTaxRate / 100, 5)])
for (const list of Object.values(counties)) list.sort((a, b) => a[0].localeCompare(b[0]))

const places = {
  surveyYear: ACS1,
  countySurvey: `${ACS5 - 4} to ${ACS5}`,
  californiaTaxYear: `${levyYear}-${String(levyYear + 1).slice(2)}`,
  growthThrough: stateGrowth.asOf,
  us: { name: 'the US', ...place('0100000US', growth(hpiUs).of('USA')) },
  states: Object.fromEntries(Object.entries(states).sort((a, b) => a[1].name.localeCompare(b[1].name))),
}
writeFileSync(new URL('../src/data/places.json', import.meta.url), `${JSON.stringify(places, null, 1)}\n`)
writeFileSync(new URL('../src/data/counties.json', import.meta.url), `${JSON.stringify(counties)}\n`)
console.log(`places: ${Object.keys(states).length} states, ${Object.values(counties).flat().length} counties`)
