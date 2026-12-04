import { address, signature } from '@solana/kit'
import { expect, test } from 'vitest'
import { INITIAL_RESERVES } from '../market/curve'
import type { TradeReceipt } from '../settlement/trade'
import { formatPnlPercent, positionPerformance } from './portfolio'

const creator = 50_000_000_000_000n
const doublePrice = { sol: INITIAL_RESERVES.sol * 2n, tokens: INITIAL_RESERVES.tokens }

function trade(direction: TradeReceipt['direction'], slot: number, tokens: bigint, lamports: bigint): TradeReceipt {
  return {
    direction, slot: slot.toString(), tokenAmount: tokens.toString(), solAmount: lamports.toString(), fee: '10000',
    mint: address('11111111111111111111111111111111'), signature: signature('1'.repeat(64)),
  }
}

test('creator inventory starts at the launch reference basis and creates no actual SOL cash flow', () => {
  expect(positionPerformance(creator, creator, INITIAL_RESERVES, [])).toEqual({
    value: 150_000_000n, basis: 150_000_000n, realized: 0n, realizedBasis: 0n, unrealized: 0n, cashFlow: 0n, closed: false,
  })
})

test('average cost accounts for buys, partial sales and sell-all using confirmed receipts in slot order', () => {
  const buy = trade('buy', 1, 10_000_000_000_000n, 60_000_000n)
  const sell = trade('sell', 2, 15_000_000_000_000n, 90_000_000n)
  expect(positionPerformance(creator, 45_000_000_000_000n, doublePrice, [sell, buy])).toEqual({
    value: 270_000_000n, basis: 157_507_500n, realized: 37_487_500n, realizedBasis: 52_502_500n, unrealized: 112_492_500n, cashFlow: 29_980_000n, closed: false,
  })
  const sellAll = trade('sell', 3, 45_000_000_000_000n, 200_000_000n)
  expect(positionPerformance(creator, 0n, doublePrice, [sellAll, sell, buy])).toEqual({
    value: 0n, basis: 0n, realized: 79_970_000n, realizedBasis: 210_010_000n, unrealized: 0n, cashFlow: 229_970_000n, closed: true,
  })
})

test('P&L percentages show signed return, round in base units and hide an undefined denominator', () => {
  expect(formatPnlPercent(3n, 8n)).toBe('+37.50%')
  expect(formatPnlPercent(-1n, 6n)).toBe('-16.67%')
  expect(formatPnlPercent(-9_999n, 10_000n)).toBe('-99.99%')
  expect(formatPnlPercent(0n, 1n)).toBe('0.00%')
  expect(formatPnlPercent(1n, 0n)).toBeNull()
  expect(formatPnlPercent(1n, null)).toBeNull()
})

test('missing balances or untracked transfers leave basis unavailable without changing actual cash flow', () => {
  const sale = trade('sell', 1, creator + 1n, 200_000_000n)
  expect(positionPerformance(creator, 0n, INITIAL_RESERVES, [sale])).toMatchObject({
    value: 0n, basis: null, realized: null, unrealized: null, cashFlow: 199_990_000n,
  })
  expect(positionPerformance(creator, undefined, INITIAL_RESERVES, [])).toMatchObject({ value: null, unrealized: null })
  expect(positionPerformance(creator, creator + 1n, INITIAL_RESERVES, []).basis).toBeNull()
})

test('a 99.99% drawdown and a zero balance without a closing trade keep the position visible', () => {
  const reserves = { ...INITIAL_RESERVES, sol: INITIAL_RESERVES.sol / 10_000n }
  expect(positionPerformance(creator, creator, reserves, [])).toMatchObject({ value: 15_000n, closed: false })
  const partial = { ...trade('sell', 2, creator / 2n, 50_000n), executionTokensAfter: (creator / 2n).toString() }
  expect(positionPerformance(creator, 0n, reserves, [partial])).toMatchObject({ value: 0n, closed: false })
})

test('a verified zero post-sale balance closes a position with a different external balance history', () => {
  const partial = { ...trade('sell', 1, creator / 2n, 50_000n), executionTokensAfter: (creator / 2n).toString() }
  const final = { ...trade('sell', 2, creator / 4n, 25_000n), executionTokensAfter: '0' }
  expect(positionPerformance(creator, 0n, INITIAL_RESERVES, [partial, final])).toMatchObject({ closed: true, realized: null })
  expect(positionPerformance(creator, 1n, INITIAL_RESERVES, [partial, final]).closed).toBe(false)
})
