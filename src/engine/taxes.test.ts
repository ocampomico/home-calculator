import { describe, expect, it } from 'vitest'
import { gainsTax, ownerTaxSaving, saltCap, stateTax, taxableHomeGain, type TaxInputs } from './taxes'

const couple: TaxInputs = { incomePerYear: 250_000, status: 'mfj', state: 'TX', taxInvestments: true }
const own = { interest: 40_000, propertyTax: 9_000, balance: 650_000 }

describe('ownerTaxSaving', () => {
  it('counts only the deductions above the standard one', () => {
    // $49,000 against $33,200, in the 22% bracket.
    expect(ownerTaxSaving(couple, own, 2027, 1)).toBeCloseTo(15_800 * 0.22, 6)
  })

  it('is zero when the standard deduction is larger', () => {
    expect(ownerTaxSaving(couple, { interest: 20_000, propertyTax: 9_000, balance: 400_000 }, 2027, 1)).toBe(0)
  })

  it('limits interest to the first $750,000 of the loan', () => {
    const big = ownerTaxSaving(couple, { interest: 80_000, propertyTax: 0, balance: 1_500_000 }, 2027, 1)
    expect(big).toBeCloseTo(ownerTaxSaving(couple, { interest: 40_000, propertyTax: 0, balance: 750_000 }, 2027, 1), 6)
  })

  it('credits an owner only for state tax a renter could not already use', () => {
    const ca = { ...couple, state: 'CA' }
    const saving = ownerTaxSaving(ca, own, 2027, 1)
    // State tax falls from $14,787.72 to $11,328.12, and federal from $36,779 to $30,810.81.
    expect(saving).toBeCloseTo(9_427.79, 2)
  })

  it('scales with prices when nothing hits a fixed cap', () => {
    const doubled = ownerTaxSaving({ ...couple }, { interest: 80_000, propertyTax: 18_000, balance: 700_000 }, 2027, 2)
    expect(doubled).toBeCloseTo(2 * ownerTaxSaving(couple, own, 2027, 1), 6)
  })
})

describe('saltCap', () => {
  it('follows the law', () => {
    expect(saltCap(2027, 200_000)).toBe(40_804)
    expect(saltCap(2027, 560_050)).toBeCloseTo(40_804 - 15_000, 6)
    expect(saltCap(2027, 900_000)).toBe(10_000)
    expect(saltCap(2030, 200_000)).toBe(10_000)
  })
})

describe('gainsTax', () => {
  it('is 15% federal on a typical income in a state without an income tax', () => {
    expect(gainsTax({ ...couple, incomePerYear: 150_000 }, 50_000, 1)).toBeCloseTo(7_500, 6)
  })
  it('is zero inside the 0% range', () => {
    expect(gainsTax({ ...couple, incomePerYear: 80_000 }, 40_000, 1)).toBe(0)
  })
  it('adds the 3.8% tax above $250,000 of income', () => {
    expect(gainsTax(couple, 50_000, 1)).toBeCloseTo(50_000 * 0.188, 6)
  })
  it('adds state tax', () => {
    const ca = { ...couple, incomePerYear: 150_000, state: 'CA' }
    expect(gainsTax(ca, 50_000, 1) - 7_500).toBeCloseTo(stateTax(200_000, 'mfj', 'CA') - stateTax(150_000, 'mfj', 'CA'), 6)
  })
  it('ignores a loss', () => {
    expect(gainsTax(couple, -5_000, 1)).toBe(0)
  })
})

describe('taxableHomeGain', () => {
  it('leaves out $500,000 for a couple after two years', () => {
    expect(taxableHomeGain(couple, 700_000, 1_300_000, 10)).toBe(100_000)
    expect(taxableHomeGain({ ...couple, status: 'single' }, 700_000, 1_300_000, 10)).toBe(350_000)
    expect(taxableHomeGain(couple, 700_000, 750_000, 1)).toBe(50_000)
    expect(taxableHomeGain(couple, 700_000, 650_000, 1)).toBe(0)
  })
})
