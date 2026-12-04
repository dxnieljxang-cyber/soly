import type { Signature } from '@solana/kit'
import { WalletError } from '../blockchain/network'
import { TOKEN_SUPPLY } from '../deployment/token'
import { recordCandle, type Candle } from './candles'
import { INITIAL_RESERVES, priceInSol, quoteCurve, type CurveQuote, type Reserves } from './curve'

const profiles = {
  bullish: { buyChance: 0.72, buyBps: [180, 780], sellBps: [180, 650], delay: [1800, 2000] },
  stagnant: { buyChance: 0.50, buyBps: [150, 650], sellBps: [150, 650], delay: [1900, 2100] },
  declining: { buyChance: 0.27, buyBps: [140, 550], sellBps: [220, 900], delay: [2000, 2200] },
} as const

export const GRADUATION_RAISE = 6_000_000_000n
export const GRADUATED_FREQUENCY_MULTIPLIER = 4
const LARGE_TRADE_CHANCE = 0.34
const LARGE_TRADE_BPS = [1_600, 3_600] as const
const LAUNCH_BUY_BPS = [450, 1_400] as const
const LAUNCH_SELL_BPS = [350, 900] as const
const SOFT_TARGET = 10
const FIRST_PEAK = 9.55
const TAPER_START = 4
const LAUNCH_PRICE = priceInSol(INITIAL_RESERVES)
const MAX_SIZING_RESERVE = 30_000_000_000n
const MAX_EVENTS = 120
type Profile = keyof typeof profiles
type EventOrigin = { source: 'simulated' } | { source: 'settled'; signature: Signature }
export type MarketEvent = EventOrigin & {
  readonly sequence: number
  readonly time: number
  readonly quote: CurveQuote
}

export interface MarketSnapshot {
  readonly profile: Profile
  readonly createdAt: number
  readonly initialBiasUntil: number
  readonly reserves: Reserves
  readonly events: readonly MarketEvent[]
  readonly candles: readonly Candle[]
  readonly tradeCount: number
  readonly volume: bigint
  readonly graduatedAt: number | null
}

interface Market {
  readonly owner: string
  snapshot: MarketSnapshot
  nextAt: number
  holds: number
  closed: boolean
  reachedPeak: boolean
}

export const marketKey = (owner: string, mint: string) => `${owner}:${mint}`

export function marketMetrics(snapshot: MarketSnapshot) {
  const { reserves, graduatedAt } = snapshot
  const raised = reserves.sol > INITIAL_RESERVES.sol ? reserves.sol - INITIAL_RESERVES.sol : 0n
  const progress = graduatedAt !== null ? 100 : Number(raised * 10_000n / GRADUATION_RAISE) / 100
  return {
    price: priceInSol(reserves),
    marketCapLamports: reserves.sol * TOKEN_SUPPLY / reserves.tokens,
    liquidityLamports: 2n * reserves.sol,
    progress,
  }
}

export function createMarketRuntime(random = Math.random, now = Date.now) {
  const markets = new Map<string, Market>()
  const active = new Map<string, number>()
  const profileBags = new Map<string, Profile[]>()
  const resetVersions = new Map<string, number>()
  const subscribers = new Map<string, Set<() => void>>()
  const between = ([minimum, maximum]: readonly [number, number]) => minimum + Math.floor(random() * (maximum - minimum + 1))

  function nextProfile(owner: string) {
    let bag = profileBags.get(owner)
    if (!bag || bag.length === 0) {
      bag = Object.keys(profiles) as Profile[]
      for (let index = bag.length - 1; index > 0; index -= 1) {
        const swap = between([0, index])
        const profile = bag[index]
        bag[index] = bag[swap]
        bag[swap] = profile
      }
      profileBags.set(owner, bag)
    }
    return bag.shift()!
  }

  function snapshot(key: string) {
    return markets.get(key)?.snapshot ?? null
  }

  function notify(key: string) {
    subscribers.get(key)?.forEach(listener => listener())
  }

  function schedule(market: Market, time: number) {
    const { profile, graduatedAt } = market.snapshot
    const speed = graduatedAt === null ? 1 : GRADUATED_FREQUENCY_MULTIPLIER
    market.nextAt = time + Math.ceil(between(profiles[profile].delay) / speed)
  }

  function register(owner: string, mint: string) {
    const key = marketKey(owner, mint)
    if (markets.has(key)) return key
    const createdAt = now()
    const market: Market = {
      owner, nextAt: createdAt, holds: 0, closed: false, reachedPeak: false,
      snapshot: {
        profile: nextProfile(owner), createdAt, initialBiasUntil: createdAt + between([60_000, 120_000]),
        reserves: INITIAL_RESERVES, events: [], candles: [], tradeCount: 0, volume: 0n, graduatedAt: null,
      },
    }
    schedule(market, createdAt)
    markets.set(key, market)
    notify(key)
    return key
  }

  function assertCurrent(key: string, quote: CurveQuote) {
    if (snapshot(key)?.reserves !== quote.before) throw new WalletError('The virtual reserves changed. Get a fresh quote.')
  }

  function accept(key: string, market: Market, quote: CurveQuote, time: number, origin: EventOrigin) {
    const previous = market.snapshot
    const tradeTime = Math.max(time, previous.events.at(-1)?.time ?? previous.createdAt)
    const sequence = previous.tradeCount + 1
    const graduatedAt = previous.graduatedAt ??
      (quote.after.sol - INITIAL_RESERVES.sol >= GRADUATION_RAISE ? tradeTime : null)
    const priceAfter = priceInSol(quote.after)
    if (priceAfter / LAUNCH_PRICE >= FIRST_PEAK) market.reachedPeak = true
    market.snapshot = {
      ...previous,
      reserves: quote.after,
      tradeCount: sequence,
      volume: previous.volume + quote.solAmount,
      graduatedAt,
      events: [...previous.events, { ...origin, time: tradeTime, sequence, quote }].slice(-MAX_EVENTS),
      candles: recordCandle(previous.candles, tradeTime, priceInSol(quote.before), priceAfter),
    }
    schedule(market, time)
    notify(key)
  }

  function tick() {
    const time = now()
    for (const [key, market] of markets) {
      if (!active.has(market.owner) || market.closed || market.holds > 0 || time < market.nextAt) continue
      const { reserves, profile, initialBiasUntil } = market.snapshot
      const launch = time < initialBiasUntil
      const settings = profiles[profile]
      const multiple = priceInSol(reserves) / LAUNCH_PRICE
      const approach = Math.max(0, Math.min(1, (multiple - TAPER_START) / (SOFT_TARGET - TAPER_START)))
      // Once the first peak is reached, reduce synthetic demand at elevated prices for the rest of the market session.
      const cooling = market.reachedPeak ? Math.max(0, Math.min(1, (multiple - 3.5) / 4.5)) : 0
      const buying = random() < (launch ? 0.78 : settings.buyChance) * (1 - 0.82 * cooling)
      const usualSize = buying
        ? (launch ? LAUNCH_BUY_BPS : settings.buyBps)
        : (launch ? LAUNCH_SELL_BPS : settings.sellBps)
      const size = random() < LARGE_TRADE_CHANCE ? LARGE_TRADE_BPS : usualSize
      const scale = buying ? 0.04 + 0.96 * (1 - approach) ** 2 : 1
      const sizingReserve = reserves.sol > MAX_SIZING_RESERVE ? MAX_SIZING_RESERVE : reserves.sol
      const budget = sizingReserve * BigInt(Math.max(1, Math.round(between(size) * scale))) / 10_000n
      const input = buying ? budget : reserves.tokens * budget / reserves.sol
      let quote: CurveQuote
      try {
        quote = quoteCurve(reserves, buying ? 'buy' : 'sell', input)
      } catch (error) {
        if (!(error instanceof WalletError)) throw error
        schedule(market, time)
        continue
      }
      accept(key, market, quote, time, { source: 'simulated' })
    }
  }

  return {
    register,
    snapshot,
    read: (key: string) => snapshot(key)?.reserves ?? INITIAL_RESERVES,
    assertCurrent,
    tick,
    setPositionClosed(key: string, closed: boolean) {
      const market = markets.get(key)
      if (market) market.closed = closed
    },
    resetVersion: (owner: string) => resetVersions.get(owner) ?? 0,
    reset(owner: string) {
      resetVersions.set(owner, (resetVersions.get(owner) ?? 0) + 1)
      profileBags.delete(owner)
      for (const [key, market] of markets) {
        if (market.owner !== owner) continue
        markets.delete(key)
        notify(key)
      }
    },
    activate(owner: string) {
      const count = active.get(owner) ?? 0
      active.set(owner, count + 1)
      return () => {
        const remaining = (active.get(owner) ?? 1) - 1
        if (remaining === 0) active.delete(owner)
        else active.set(owner, remaining)
      }
    },
    subscribe(key: string, listener: () => void) {
      const listeners = subscribers.get(key) ?? new Set()
      subscribers.set(key, listeners)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) subscribers.delete(key)
      }
    },
    hold(key: string) {
      const market = markets.get(key)
      if (!market) throw new WalletError('The virtual market is unavailable.')
      market.holds += 1
      let released = false
      return () => {
        if (released) return
        released = true
        market.holds -= 1
        if (market.holds === 0 && market.nextAt <= now()) schedule(market, now())
      }
    },
    applySettled(key: string, quote: CurveQuote, signature: Signature) {
      const market = markets.get(key)
      if (!market) throw new WalletError('The virtual market is unavailable.')
      assertCurrent(key, quote)
      accept(key, market, quote, now(), { source: 'settled', signature })
    },
  }
}

export const sessionMarkets = createMarketRuntime()
