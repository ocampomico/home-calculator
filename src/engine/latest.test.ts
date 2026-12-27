import { describe, expect, it } from 'vitest'
import counties from '../data/counties.json'
import places from '../data/places.json'
import rates from '../data/rates.json'
import { DEFAULT_HOME, DEFAULT_INCOME, DEFAULT_RENT, hydrate } from '../state'
import { fillInputs, fillRent, latestFigures, latestRate, mismatch, type Place } from './latest'

const RATES = { asOf: '2026-12-24', fixed30: 7.2, fixed15: 6.6 }
const LA: Place = { state: 'CA', county: 'Los Angeles County', countyTax: 0.0118 }
const latest = latestFigures(DEFAULT_HOME, LA, places.states.CA, RATES)

describe('filling in published figures', () => {
  it('uses the rate for the closest surveyed term', () => {
    for (const term of [30, 20]) expect(latestRate(term, RATES)).toBeCloseTo(0.072, 8)
    for (const term of [15, 10]) expect(latestRate(term, RATES)).toBeCloseTo(0.066, 8)
  })

  it('prefers the county tax rate and turns Prop 13 on in California only', () => {
    expect(latest.propertyTaxRate).toBe(0.0118)
    expect(latest.prop13).toBe(true)
    const texas = latestFigures(DEFAULT_HOME, { state: 'TX', county: '', countyTax: null }, places.states.TX, RATES)
    expect(texas.propertyTaxRate).toBe(places.states.TX.propertyTax)
    expect(texas.prop13).toBe(false)
  })

  it('leaves typed values alone and fills the rest', () => {
    const { home } = fillInputs({ ...DEFAULT_HOME, rate: 0.05 }, DEFAULT_INCOME, ['rate'], latest)
    expect(home.rate).toBe(0.05)
    expect(home.propertyTaxRate).toBe(0.0118)
  })

  it('drops PMI from 20% down and brings the typed rate back below it', () => {
    const at = (downPct: number) => fillInputs({ ...DEFAULT_HOME, downPct, pmiRate: 0.007 }, DEFAULT_INCOME, [], latest).home.pmiRate
    expect([at(0.25), at(0.2), at(0.19)]).toEqual([0, 0, 0.007])
  })

  it('suggests a price from income and never moves the one that is set', () => {
    const at = (incomePerYear: number, rate: number) => fillInputs({ ...DEFAULT_HOME, price: 725_000, rate }, { ...DEFAULT_INCOME, incomePerYear }, ['incomePerYear', 'rate'], latest)
    expect(at(200_000, 0.06).comfortable.price).toBeGreaterThan(at(100_000, 0.06).comfortable.price)
    expect(at(200_000, 0.06).comfortable.price).toBeGreaterThan(at(200_000, 0.08).comfortable.price)
    expect([at(200_000, 0.06).home.price, at(100_000, 0.08).home.price]).toEqual([725_000, 725_000])
  })
})

describe('saved inputs', () => {
  it('keeps values changed before figures were filled in, and drops the old example ones', () => {
    const old = { price: 640_000, downPct: 0.1, rate: 0.065, termYears: 30, propertyTaxRate: 0.012, prop13: true, insurancePerYear: 3_100, hoaPerMonth: 0, pmiRate: 0.005, extraPerMonth: 0, closingPct: 0.02 }
    const s = hydrate({ home: old })
    expect(s.edited).toEqual(['insurancePerYear'])
    expect(s.home.price).toBe(640_000)
    expect(s.home.downPct).toBe(0.1)
  })

  it('starts clean from nothing or junk', () => {
    expect(hydrate(null).edited).toEqual([])
    expect(hydrate(null).home.price).toBeGreaterThan(100_000)
    expect(hydrate({ edited: ['nope'], place: { state: 'ZZ' } })).toMatchObject({ edited: [], place: { state: '' } })
  })
})

describe('data files', () => {
  it('has believable figures for every state and county', () => {
    expect(Object.keys(places.states)).toHaveLength(51)
    for (const p of [places.us, ...Object.values(places.states)]) {
      expect(p.propertyTax, p.name).toBeGreaterThan(0.002)
      expect(p.propertyTax, p.name).toBeLessThan(0.03)
      expect(p.insurance, p.name).toBeGreaterThan(500)
      expect(p.income, p.name).toBeGreaterThan(40_000)
      expect(p.rent, p.name).toBeGreaterThan(500)
      expect(p.growth, p.name).toBeGreaterThan(0)
    }
    expect(Object.keys(counties).sort()).toEqual(Object.keys(places.states).sort())
    for (const [, rate] of Object.values(counties).flat() as [string, number][]) expect(rate).toBeLessThan(0.04)
    expect(rates.fixed30).toBeGreaterThan(1)
  })
})

describe('rent', () => {
  it('follows the area median until one is typed', () => {
    expect(fillRent(DEFAULT_RENT, [], latest).rentPerMonth).toBe(places.states.CA.rent)
    expect(fillRent({ ...DEFAULT_RENT, rentPerMonth: 2_900 }, ['rentPerMonth'], latest).rentPerMonth).toBe(2_900)
  })

  it('drops the old $3,800 example from saves and keeps anything else', () => {
    const edited = (rentPerMonth: number, saved: string[] = []) => hydrate({ rent: { ...DEFAULT_RENT, rentPerMonth }, edited: saved }).edited
    expect(edited(3_800)).toEqual([])
    expect(edited(3_800, ['rentPerMonth'])).toEqual(['rentPerMonth'])
    expect(edited(2_900)).toEqual(['rentPerMonth'])
    expect(edited(0)).toEqual([])
  })

  it('spots a rent and a price that are not for similar homes', () => {
    expect(mismatch(3_800, 298_000)).toBe('rent')
    expect(mismatch(1_500, 900_000)).toBe('price')
    expect([mismatch(1_700, 298_000), mismatch(4_000, 888_000), mismatch(0, 500_000)]).toEqual([null, null, null])
  })
})
