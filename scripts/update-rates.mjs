// Writes the latest Freddie Mac mortgage rates to src/data/rates.json. Runs before every build.
// If the download fails or looks wrong, the committed file stays and the build carries on.
import { writeFileSync } from 'node:fs'

const URL_ = 'https://www.freddiemac.com/pmms/docs/PMMS_history.csv'
const OUT = new URL('../src/data/rates.json', import.meta.url)

try {
  const res = await fetch(URL_, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const [head, ...rows] = (await res.text()).trim().split(/\r?\n/).map((l) => l.split(','))
  const last = Object.fromEntries(head.map((k, i) => [k, rows.at(-1)[i]]))
  const [m, d, y] = last.date.split('/')
  const asOf = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  const fixed30 = Number(last.pmms30)
  const fixed15 = Number(last.pmms15)
  if (!/^\d{4}-\d\d-\d\d$/.test(asOf) || ![fixed30, fixed15].every((r) => r > 1 && r < 20)) throw new Error(`unexpected row: ${rows.at(-1)}`)
  writeFileSync(OUT, `${JSON.stringify({ asOf, fixed30, fixed15 }, null, 2)}\n`)
  console.log(`rates: ${fixed30}% (30 yr), ${fixed15}% (15 yr) as of ${asOf}`)
} catch (e) {
  console.warn(`rates: keeping the saved file, ${e.message}`)
}
