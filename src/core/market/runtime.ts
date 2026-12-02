import type { Signature } from '@solana/kit'
import { WalletError } from '../blockchain/network'
import { TOKEN_SUPPLY } from '../deployment/token'
import { INITIAL_RESERVES, priceInSol, quoteCurve, type CurveQuote, type Reserves } from './curve'

const profiles = {
  bullish: { buyChance: 0.72, buy: [180, 620], sell: [150, 500], delay: [1800, 4500] },
  stagnant: { buyChance: 0.50, buy: [80, 240], sell: [80, 240], delay: [2800, 5800] },
  declining: { buyChance: 0.27, buy: [100, 300], sell: [140, 550], delay: [2500, 5300] },
} as const

export const GRADUATION_RAISE = 8_500_000_000n
export const GRADUATED_FREQUENCY_MULTIPLIER = 4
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
  readonly tradeCount: number
  readonly volume: bigint
  readonly graduatedAt: number | null
}

interface Market {
  readonly owner: string
  snapshot: MarketSnapshot
  nextAt: number
  holds: number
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

export function chartPoints(snapshot: MarketSnapshot) {
  const points = snapshot.events.map(event => ({ time: event.time, price: priceInSol(event.quote.after) }))
  if (snapshot.events.length === snapshot.tradeCount) {
    points.unshift({ time: snapshot.createdAt, price: priceInSol(INITIAL_RESERVES) })
  }
  return points
}

export function createMarketRuntime(random = Math.random, now = Date.now) {
  const markets = new Map<string, Market>()
  const active = new Map<string, number>()
  const profileBags = new Map<string, Profile[]>()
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
      owner, nextAt: createdAt, holds: 0,
      snapshot: {
        profile: nextProfile(owner), createdAt, initialBiasUntil: createdAt + between([60_000, 120_000]),
        reserves: INITIAL_RESERVES, events: [], tradeCount: 0, volume: 0n, graduatedAt: null,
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
    const sequence = previous.tradeCount + 1
    const graduatedAt = previous.graduatedAt ??
      (quote.after.sol - INITIAL_RESERVES.sol >= GRADUATION_RAISE ? time : null)
    market.snapshot = {
      ...previous,
      reserves: quote.after,
      tradeCount: sequence,
      volume: previous.volume + quote.solAmount,
      graduatedAt,
      events: [...previous.events, { ...origin, time, sequence, quote }].slice(-MAX_EVENTS),
    }
    schedule(market, time)
    notify(key)
  }

  function tick() {
    const time = now()
    for (const [key, market] of markets) {
      if (!active.has(market.owner) || market.holds > 0 || time < market.nextAt) continue
      const { reserves, profile, initialBiasUntil } = market.snapshot
      const launch = time < initialBiasUntil
      const settings = profiles[profile]
      const buying = random() < (launch ? 0.78 : settings.buyChance)
      const budget = BigInt(between(buying
        ? (launch ? [240, 720] : settings.buy)
        : (launch ? [100, 380] : settings.sell))) * 1_000_000n
      const desired = buying ? budget : reserves.tokens * budget / reserves.sol
      const sellLimit = reserves.tokens / 8n
      const input = !buying && desired > sellLimit ? sellLimit : desired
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
