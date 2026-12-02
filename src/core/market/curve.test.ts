import { expect, test } from 'vitest'
import { createMarketBook, INITIAL_RESERVES, quoteCurve, sellAmount } from './curve'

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

test('sell presets use current real holdings and round down without overselling', () => {
  expect(sellAmount(11n, 25)).toBe(2n)
  expect(sellAmount(11n, 50)).toBe(5n)
  expect(sellAmount(11n, 75)).toBe(8n)
  expect(sellAmount(11n, 100)).toBe(11n)
  expect(() => sellAmount(1n, 25)).toThrow('not enough')
  expect(() => sellAmount(100n, 101)).toThrow('Choose')
})

test('market books keep mint state independent and reject stale quotes', () => {
  const book = createMarketBook()
  const first = quoteCurve(book.read('first'), 'buy', 1_000_000n)
  const stale = quoteCurve(book.read('first'), 'buy', 2_000_000n)
  book.apply('first', first)
  expect(book.read('first')).toBe(first.after)
  expect(book.read('second')).toBe(INITIAL_RESERVES)
  expect(() => book.apply('first', stale)).toThrow('changed')
})
