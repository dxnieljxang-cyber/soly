import { trendFixtures, type TrendFixture } from './fixture'

const MINUTE = 60_000
export const TREND_UPDATE_MS = 12_000
const MAX_ACTIVITY = 20

export type Trend = Omit<TrendFixture, 'minutesAgo'> & { readonly timestamp: number }
export type TrendSelection = Pick<Trend, 'id' | 'title' | 'suggestions'>

export interface TrendFilters {
  minTweets: number | null
  keywords: string
  minGrowth: number | null
  ageMinutes: number | null
}

export const DEFAULT_TREND_FILTERS: TrendFilters = { minTweets: null, keywords: '', minGrowth: null, ageMinutes: null }

export function growthPercent(trend: Trend) {
  return trend.baselineTweetCount > 0
    ? (trend.tweetCount - trend.baselineTweetCount) / trend.baselineTweetCount * 100
    : 0
}

export function filterTrends(trends: readonly Trend[], filters: TrendFilters, now: number) {
  const keywords = filters.keywords.toLowerCase().split(/[\s,#]+/).filter(Boolean)
  const oldest = filters.ageMinutes === null ? -Infinity : now - filters.ageMinutes * MINUTE
  return trends.filter(trend => {
    if (trend.timestamp < oldest ||
        (filters.minTweets !== null && trend.tweetCount < filters.minTweets) ||
        (filters.minGrowth !== null && growthPercent(trend) < filters.minGrowth)) return false
    const text = [trend.title, ...trend.hashtags, ...Object.keys(trend.keywords)].join(' ').toLowerCase()
    return keywords.every(keyword => text.includes(keyword))
  })
}

type ActivitySource = 'monitor' | 'deployment'
type ActivityItem = { readonly id: number; readonly time: number; readonly source: ActivitySource; readonly message: string }

interface MonitorSnapshot {
  readonly asOf: number
  readonly monitoring: boolean
  readonly trends: readonly Trend[]
  readonly activity: readonly ActivityItem[]
}

export function createTrendMonitor(fixtures: readonly TrendFixture[] = trendFixtures, now = Date.now, random = Math.random, monitoring = true) {
  const seeds = new Map(fixtures.map(fixture => [fixture.id, fixture]))
  const listeners = new Set<() => void>()
  let sequence = 0

  function initialSnapshot(monitoring: boolean): MonitorSnapshot {
    const asOf = now()
    return {
      asOf, monitoring,
      trends: fixtures.map(({ minutesAgo, ...trend }) => ({ ...trend, timestamp: asOf - minutesAgo * MINUTE }))
        .sort((left, right) => right.timestamp - left.timestamp),
      activity: [{ id: ++sequence, time: asOf, source: 'monitor', message: `Preloaded ${fixtures.length} sample trends.` }],
    }
  }
  let state = initialSnapshot(monitoring)

  function update(next: MonitorSnapshot) {
    state = next
    listeners.forEach(listener => listener())
  }

  function activity(source: ActivitySource, message: string, time: number) {
    return [{ id: ++sequence, time, source, message }, ...state.activity].slice(0, MAX_ACTIVITY)
  }

  return {
    snapshot: () => state,
    reset() { update(initialSnapshot(state.monitoring)) },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setMonitoring(monitoring: boolean) {
      if (monitoring === state.monitoring) return
      const asOf = now()
      const message = monitoring ? 'Simulated count updates started.' : 'Simulated count updates stopped.'
      update({ ...state, asOf, monitoring, activity: activity('monitor', message, asOf) })
    },
    tick() {
      const asOf = now()
      if (!state.monitoring) {
        update({ ...state, asOf })
        return
      }
      let added = 0
      const trends = state.trends.map(trend => {
        const increase = Math.max(1, Math.floor(trend.tweetCount * (0.002 + random() * 0.006)))
        const tweetCount = trend.tweetCount + increase
        const seed = seeds.get(trend.id)!
        const keywords = Object.fromEntries(Object.entries(seed.keywords).map(([keyword, count]) => [
          keyword, Math.min(tweetCount, Math.round(count * tweetCount / Math.max(1, seed.tweetCount))),
        ]))
        added += increase
        return { ...trend, tweetCount, keywords }
      })
      update({
        ...state, asOf, trends,
        activity: activity('monitor', `Updated ${trends.length} sample trends (+${added.toLocaleString('en-US')} tweets).`, asOf),
      })
    },
    logDeployment(message: string) {
      const asOf = now()
      update({ ...state, asOf, activity: activity('deployment', message, asOf) })
    },
  }
}

export type TrendMonitorRuntime = ReturnType<typeof createTrendMonitor>
