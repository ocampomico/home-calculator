import { rentVsBuy, type HomeInputs, type RentInputs } from './mortgage'
import type { TaxInputs } from './taxes'

export type FlipId = 'years' | 'appreciation' | 'investReturn' | 'rate'
/**
 * Rent at which both sides end up even: buying wins above it. 0 when buying wins at any rent, null
 * when renting does. A higher rent never helps the renter, so there is only one such point.
 */
export function tieRent(h: HomeInputs, r: RentInputs, t: TaxInputs | null): number | null {
  const buying = (rentPerMonth: number) => {
    const { points } = rentVsBuy(h, { ...r, rentPerMonth }, t)
    const end = points[points.length - 1]
    return end.buyNetWorth >= end.rentNetWorth
  }
  if (buying(0)) return 0
  let low = 0
  let high = Math.max(1_000, h.price / 100)
  for (let i = 0; !buying(high); i++) {
    if (i === 6) return null
    low = high
    high *= 2
  }
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2
    if (buying(mid)) high = mid
    else low = mid
  }
  return high
}

export type Flip = {
  id: FlipId
  now: number
  /** Closest value that hands the win to the other side, everything else unchanged. Null if none in range does. */
  at: number | null
}

type Lever = { id: FlipId; now: number; min: number; max: number; whole?: boolean; apply: (v: number) => [HomeInputs, RentInputs] }

const STEPS = 40
/** A change to each input that feels about equally large, for putting the closest one first. */
const NOTABLE: Record<FlipId, number> = { years: 3, appreciation: 0.01, investReturn: 0.015, rate: 0.01 }

/** For each input, how far it would have to move on its own to change who is ahead at the end. Closest first. */
export function findFlips(h: HomeInputs, r: RentInputs, t: TaxInputs | null): Flip[] {
  const levers: Lever[] = [
    { id: 'years', now: Math.round(r.years), min: 1, max: 40, whole: true, apply: (years) => [h, { ...r, years }] },
    { id: 'appreciation', now: r.appreciation, min: -0.03, max: 0.1, apply: (appreciation) => [h, { ...r, appreciation }] },
    { id: 'investReturn', now: r.investReturn, min: 0, max: 0.15, apply: (investReturn) => [h, { ...r, investReturn }] },
    { id: 'rate', now: h.rate, min: 0, max: 0.12, apply: (rate) => [{ ...h, rate }, r] },
  ]
  const buying = (args: [HomeInputs, RentInputs]) => {
    const { points } = rentVsBuy(...args, t)
    const end = points[points.length - 1]
    return end.buyNetWorth >= end.rentNetWorth
  }
  const today = buying([h, r])
  const flips = levers.map(({ id, now, min, max, whole, apply }) => {
    const search = (edge: number): number | null => {
      if ((edge - now) * Math.sign(edge - now) <= 0) return null
      const steps = whole ? Math.abs(edge - now) : STEPS
      let same = now
      for (let i = 1; i <= steps; i++) {
        const v = now + ((edge - now) * i) / steps
        if (buying(apply(v)) === today) {
          same = v
          continue
        }
        if (whole) return Math.round(v)
        let flipped = v
        for (let k = 0; k < 20; k++) {
          const mid = (same + flipped) / 2
          if (buying(apply(mid)) === today) same = mid
          else flipped = mid
        }
        return flipped
      }
      return null
    }
    const found = [search(min), search(max)].filter((v) => v !== null)
    return { id, now, at: found.length ? found.reduce((a, b) => (Math.abs(a - now) <= Math.abs(b - now) ? a : b)) : null }
  })
  const distance = (f: Flip) => (f.at === null ? Infinity : Math.abs(f.at - f.now) / NOTABLE[f.id])
  return flips.sort((a, b) => (distance(a) < distance(b) ? -1 : distance(a) > distance(b) ? 1 : 0))
}
