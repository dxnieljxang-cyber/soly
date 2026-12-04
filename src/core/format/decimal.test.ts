import { expect, test } from 'vitest'
import { compactDecimal, compactDecimalText } from './decimal'

test('long fractional amounts show four regular digits followed by a small fifth digit', () => {
  expect(compactDecimalText('305.69283')).toBe('305.6928₃')
  expect(compactDecimalText('-12,345.987654')).toBe('-12,345.9876₅')
  expect(compactDecimal('12.3456001').exact).toBe('12.3456001')
  expect(compactDecimalText('12.3456001')).toBe('12.3456₀')
})

test('tiny values represent leading zeros as a subscript and preserve up to four significant digits', () => {
  expect(compactDecimalText('0.00000000312345')).toBe('0.0₈3123')
  expect(compactDecimalText(-9.12345e-16)).toBe('-0.0₁₅9123')
  expect(compactDecimal(3e-9).exact).toBe('0.000000003')
  expect(compactDecimalText('0.00001')).toBe('0.0₄1')
})

test('zero, integers and short decimals stay legible and keep their full value', () => {
  expect(compactDecimalText(0)).toBe('0')
  expect(compactDecimalText(1e6)).toBe('1,000,000')
  expect(compactDecimalText('0.0001')).toBe('0.0001')
  expect(compactDecimalText('-0.25')).toBe('-0.25')
})
