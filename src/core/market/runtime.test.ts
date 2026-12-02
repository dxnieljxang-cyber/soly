import { signature } from '@solana/kit'
import { expect, test } from 'vitest'
import { INITIAL_RESERVES, priceInSol, quoteCurve } from './curve'
import { chartPoints, createMarketRuntime, GRADUATION_RAISE, marketMetrics } from './runtime'

const receipt = signature('1'.repeat(64))

function randomFrom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
    return seed / 2 ** 32
  }
}

test('seeded scheduling assigns three different profiles and stays deterministic', () => {
  function run() {
    let time = 0
    const runtime = createMarketRuntime(randomFrom(412), () => time)
    const keys = ['alpha', 'beta', 'gamma'].map(mint => runtime.register('owner', mint))
    const other = runtime.register('other', 'alpha')
    runtime.activate('owner')

    const profiles = keys.map(key => runtime.snapshot(key)!.profile)
    expect(new Set(profiles)).toEqual(new Set(['bullish', 'stagnant', 'declining']))
    for (const key of keys) {
      const initial = runtime.snapshot(key)!
      expect(initial.initialBiasUntil).toBeGreaterThanOrEqual(60_000)
      expect(initial.initialBiasUntil).toBeLessThanOrEqual(120_000)
      expect(initial.reserves).toBe(INITIAL_RESERVES)
    }
    for (time = 250; time <= 140_000; time += 250) runtime.tick()
    expect(runtime.snapshot(other)?.tradeCount).toBe(0)
    const snapshots = keys.map(key => runtime.snapshot(key)!)
    expect(new Set(snapshots.map(item => item.reserves.sol)).size).toBe(3)
    return snapshots
  }
  expect(run()).toEqual(run())
})

test('the launch bias and later profile produce different directions with the same random draw', () => {
  let time = 0
  let draw = 0.65
  const runtime = createMarketRuntime(() => draw, () => time)
  const keys = ['a', 'b', 'c'].map(mint => runtime.register('owner', mint))
  runtime.activate('owner')
  time = 6_000
  runtime.tick()
  for (const key of keys) expect(runtime.snapshot(key)?.events[0].quote.direction).toBe('buy')

  time = 121_000
  runtime.tick()
  for (const key of keys) {
    const market = runtime.snapshot(key)!
    expect(market.events.at(-1)?.quote.direction).toBe(market.profile === 'bullish' ? 'buy' : 'sell')
    expect(market.events[0].time).toBeLessThan(market.events[1].time)
  }
  draw = 0.40
  time = 127_000
  runtime.tick()
  const stagnant = keys.find(key => runtime.snapshot(key)?.profile === 'stagnant')!
  expect(runtime.snapshot(stagnant)?.events.at(-1)?.quote.direction).toBe('buy')
})

test('accepted events drive the chart, volume, liquidity and market cap', () => {
  let time = 0
  const runtime = createMarketRuntime(randomFrom(19), () => time)
  const key = runtime.register('owner', 'mint')
  runtime.activate('owner')
  for (time = 250; time < 20_000; time += 250) runtime.tick()
  const before = runtime.snapshot(key)!
  expect(before.events.length).toBeGreaterThan(0)
  expect(before.events.every(event => event.source === 'simulated' && !('signature' in event))).toBe(true)
  const realBuy = quoteCurve(before.reserves, 'buy', 10_000_000n)
  runtime.applySettled(key, realBuy, receipt)
  const snapshot = runtime.snapshot(key)!
  expect(snapshot.events.at(-1)).toMatchObject({ source: 'settled', signature: receipt, quote: realBuy })
  expect(snapshot.reserves).toBe(realBuy.after)
  expect(snapshot.volume).toBe(snapshot.events.reduce((sum, event) => sum + event.quote.solAmount, 0n))
  expect(chartPoints(snapshot)).toEqual([
    { time: 0, price: priceInSol(INITIAL_RESERVES) },
    ...snapshot.events.map(event => ({ time: event.time, price: priceInSol(event.quote.after) })),
  ])
  expect(marketMetrics(snapshot)).toMatchObject({
    price: priceInSol(realBuy.after),
    liquidityLamports: 2n * realBuy.after.sol,
    marketCapLamports: realBuy.after.sol * INITIAL_RESERVES.tokens / realBuy.after.tokens,
  })
  expect(() => runtime.applySettled(key, realBuy, receipt)).toThrow('reserves changed')
})

test('graduation happens once at 8.5 net SOL and schedules trades four times faster', () => {
  function timeUntilNextTrade(graduate: boolean) {
    let time = 0
    const runtime = createMarketRuntime(() => 0.5, () => time)
    const key = runtime.register('owner', 'mint')
    runtime.activate('owner')
    if (graduate) runtime.applySettled(key, quoteCurve(runtime.read(key), 'buy', GRADUATION_RAISE), receipt)
    for (time = 1; time <= 6_000; time += 1) {
      runtime.tick()
      if (runtime.snapshot(key)?.events.at(-1)?.source === 'simulated') break
    }
    return { runtime, key, delay: time }
  }
  const initial = timeUntilNextTrade(false)
  const graduated = timeUntilNextTrade(true)
  expect(graduated.delay).toBe(Math.ceil(initial.delay / 4))
  const { runtime, key } = graduated
  const before = runtime.snapshot(key)!
  expect(before.graduatedAt).toBe(0)
  runtime.applySettled(key, quoteCurve(before.reserves, 'sell', INITIAL_RESERVES.tokens / 2n), receipt)
  const after = runtime.snapshot(key)!
  expect(after.reserves.sol - INITIAL_RESERVES.sol).toBeLessThan(GRADUATION_RAISE)
  expect(after.graduatedAt).toBe(0)
  expect(marketMetrics(after).progress).toBe(100)
})

test('review and settlement holds keep one mint stable while unseen markets continue', () => {
  let time = 0
  const runtime = createMarketRuntime(randomFrom(29), () => time)
  const first = runtime.register('owner', 'first')
  const second = runtime.register('owner', 'second')
  const deactivate = runtime.activate('owner')
  const listener = () => {}
  const unsubscribe = runtime.subscribe(second, listener)
  unsubscribe()
  const releaseReview = runtime.hold(first)
  const releaseSettlement = runtime.hold(first)
  time = 15_000
  runtime.tick()
  expect(runtime.snapshot(first)?.tradeCount).toBe(0)
  expect(runtime.snapshot(second)?.tradeCount).toBe(1)
  releaseReview()
  runtime.tick()
  expect(runtime.snapshot(first)?.tradeCount).toBe(0)
  releaseSettlement()
  time += 6_000
  runtime.tick()
  expect(runtime.snapshot(first)?.tradeCount).toBe(1)
  expect(runtime.snapshot(second)?.tradeCount).toBe(2)
  deactivate()
  time += 20_000
  runtime.tick()
  expect(runtime.snapshot(second)?.tradeCount).toBe(2)
  runtime.activate('owner')
  runtime.tick()
  expect(runtime.snapshot(second)?.tradeCount).toBe(3)
})

test('event history stays bounded while session volume and count include all trades', () => {
  let time = 0
  const runtime = createMarketRuntime(() => 0.5, () => time)
  const key = runtime.register('owner', 'mint')
  runtime.activate('owner')
  let volume = 0n
  for (let tick = 0; tick < 180; tick += 1) {
    time += 6_000
    runtime.tick()
    volume += runtime.snapshot(key)!.events.at(-1)!.quote.solAmount
  }
  const snapshot = runtime.snapshot(key)!
  expect(snapshot.tradeCount).toBe(180)
  expect(snapshot.events).toHaveLength(120)
  expect(snapshot.events[0].sequence).toBe(61)
  expect(snapshot.volume).toBe(volume)
  expect(chartPoints(snapshot)).toHaveLength(120)
})
