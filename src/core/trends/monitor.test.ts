import { expect, test, vi } from 'vitest'
import { validateTokenDraft } from '../deployment/token'
import { trendFixtures } from './fixture'
import { createTrendMonitor, DEFAULT_TREND_FILTERS, filterTrends, growthPercent } from './monitor'

const NOW = Date.UTC(2026, 11, 2, 12)

test('preloads all fixture trends in recency order with usable paired suggestions', () => {
  const monitor = createTrendMonitor([...trendFixtures].reverse(), () => NOW)
  const { trends, activity } = monitor.snapshot()
  expect(trends.map(trend => trend.id)).toEqual(trendFixtures.map(trend => trend.id))
  expect(trends[0].timestamp).toBe(NOW - 18 * 60_000)
  expect(activity[0].message).toBe('Preloaded 6 sample trends.')
  for (const fixture of trendFixtures) {
    for (const suggestion of fixture.suggestions) {
      expect(validateTokenDraft(suggestion.name, suggestion.ticker, '5')).toMatchObject(suggestion)
    }
  }
})

test('filters are optional, combined and inclusive at their thresholds', () => {
  const { trends } = createTrendMonitor(trendFixtures, () => NOW).snapshot()
  const ids = (filters: Partial<typeof DEFAULT_TREND_FILTERS>) =>
    filterTrends(trends, { ...DEFAULT_TREND_FILTERS, ...filters }, NOW).map(trend => trend.id)

  expect(ids({})).toHaveLength(6)
  expect(ids({ keywords: 'COFFEE, #StudyFuel, campus' })).toEqual(['midnight-coffee'])
  expect(ids({ keywords: 'coffee delivery' })).toEqual([])
  expect(ids({ minTweets: 6500 })).toEqual(['campus-cat', 'rooftop-aurora'])
  expect(ids({ minGrowth: growthPercent(trends[2]) })).toEqual(['campus-cat', 'robot-race'])
  expect(ids({ ageMinutes: 42 })).toEqual(['midnight-coffee', 'campus-cat'])
  expect(ids({ ageMinutes: 60, minTweets: 2000, minGrowth: 35, keywords: 'campus' })).toEqual(['campus-cat'])
})

test('ticks update totals and keyword counts without creating or retimestamping trends', () => {
  let time = NOW
  const monitor = createTrendMonitor(trendFixtures, () => time, () => 0.5)
  const original = monitor.snapshot().trends
  time += 12_000
  monitor.tick()
  const updated = monitor.snapshot()
  expect(updated.asOf).toBe(time)
  expect(updated.trends.map(trend => [trend.id, trend.timestamp])).toEqual(original.map(trend => [trend.id, trend.timestamp]))
  expect(updated.trends[0]).toMatchObject({ tweetCount: 2412, baselineTweetCount: 1800, keywords: { coffee: 1387 } })
  expect(growthPercent(updated.trends[0])).toBe(34)
  expect(updated.activity[0].message).toMatch(/^Updated 6 sample trends/)
  for (const trend of updated.trends) {
    expect(Object.values(trend.keywords).every(count => count <= trend.tweetCount)).toBe(true)
  }
})

test('stopping monitoring holds counts while deployment activity and recency continue', () => {
  let time = NOW
  const monitor = createTrendMonitor(trendFixtures, () => time, () => 0.5)
  const notify = vi.fn()
  const stop = monitor.subscribe(notify)
  monitor.setMonitoring(false)
  const frozen = monitor.snapshot().trends
  time += 3_600_000
  monitor.tick()
  expect(monitor.snapshot().trends).toBe(frozen)
  expect(filterTrends(frozen, { ...DEFAULT_TREND_FILTERS, ageMinutes: 60 }, monitor.snapshot().asOf)).toEqual([])
  monitor.logDeployment('Quote ready for Midnight Mocha (MOCHA).')
  monitor.setMonitoring(true)
  monitor.tick()
  expect(monitor.snapshot().activity.slice(0, 4).map(item => item.source)).toEqual(['monitor', 'monitor', 'deployment', 'monitor'])
  expect(monitor.snapshot().trends[0].tweetCount).toBeGreaterThan(frozen[0].tweetCount)
  expect(notify).toHaveBeenCalledTimes(5)
  stop()
  monitor.tick()
  expect(notify).toHaveBeenCalledTimes(5)
})
