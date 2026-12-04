import { expect, test } from 'vitest'
import { INITIAL_RESERVES, priceInSol, quoteCurve, sellAmount } from './curve'

test('buy and sell round down in base units and preserve the reserve product', () => {
  const buy = quoteCurve(INITIAL_RESERVES, 'buy', 10_000_000n)
  expect(buy).toMatchObject({
    tokenAmount: 3_322_259_136_212n,
    solAmount: 10_000_000n,
    after: { sol: 3_010_000_000n, tokens: 996_677_740_863_788n },
  })
  const sell = quoteCurve(buy.after, 'sell', buy.tokenAmount)
  expect(sell.solAmount).toBe(9_999_999n)
  expect(sell.after).toEqual({ sol: 3_000_000_001n, tokens: INITIAL_RESERVES.tokens })
  for (const quote of [buy, sell]) {
    expect(quote.after.sol * quote.after.tokens >= quote.before.sol * quote.before.tokens).toBe(true)
    expect(quote.priceImpactBps).toBeGreaterThan(0n)
  }
})

test('quotes reject invalid reserves and amounts and cannot empty a reserve', () => {
  for (const value of [0n, -1n, 1n << 64n]) expect(() => quoteCurve(INITIAL_RESERVES, 'buy', value)).toThrow()
  expect(() => quoteCurve({ sol: 0n, tokens: 1n }, 'buy', 1n)).toThrow('positive')
  expect(() => quoteCurve(INITIAL_RESERVES, 'sell', 1n)).toThrow('no executable output')
  const large = quoteCurve(INITIAL_RESERVES, 'sell', (1n << 64n) - 1n)
  expect(large.after.sol).toBeGreaterThan(0n)
  expect(large.solAmount).toBeLessThan(INITIAL_RESERVES.sol)
})

test('sell presets and custom percentages use current holdings and round down without overselling', () => {
  expect(sellAmount(11n, 25)).toBe(2n)
  expect(sellAmount(11n, 50)).toBe(5n)
  expect(sellAmount(11n, 75)).toBe(8n)
  expect(sellAmount(11n, 100)).toBe(11n)
  expect(() => sellAmount(1n, 25)).toThrow('not enough')
  expect(sellAmount(10_002n, '37.25%')).toBe(3725n)
  expect(sellAmount(10_000n, '.01')).toBe(1n)
  for (const invalid of ['0', '100.01', '0.009', '1e1', '-5', '', '.', 'NaN']) {
    expect(() => sellAmount(100n, invalid)).toThrow('sell percentage')
  }
})

test('the synthetic target leaves executable reserve quotes open above 10×', () => {
  const quote = quoteCurve(INITIAL_RESERVES, 'buy', 7_000_000_000n)
  expect(priceInSol(quote.after)).toBeGreaterThan(priceInSol(INITIAL_RESERVES) * 10)
  expect(quote.after.sol * quote.after.tokens).toBeGreaterThanOrEqual(INITIAL_RESERVES.sol * INITIAL_RESERVES.tokens)
})
