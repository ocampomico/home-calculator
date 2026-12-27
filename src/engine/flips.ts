import { rentVsBuy, type HomeInputs, type RentInputs } from './mortgage'
import type { TaxInputs } from './taxes'

export type FlipId = 'rent' | 'years' | 'appreciation' | 'investReturn' | 'rate'
export type Flip = {
  id: FlipId
  now: number
  /** Closest value that hands the win to the other side, everything else unchanged. Null if none in range does. */
  at: number | null
}

type Lever = { id: FlipId; now: number; min: number; max: number; whole?: boolean; apply: (v: number) => [HomeInputs, RentInputs] }

const STEPS = 40

/** For each input, how far it would have to move on its own to change who is ahead at the end. */
export function findFlips(h: HomeInputs, r: RentInputs, t: TaxInputs | null): Flip[] {
  const levers: Lever[] = [
    { id: 'rent', now: r.rentPerMonth, min: 0, max: Math.max(r.rentPerMonth * 3, 10_000), apply: (rentPerMonth) => [h, { ...r, rentPerMonth }] },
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
  return levers.map(({ id, now, min, max, whole, apply }) => {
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
}
