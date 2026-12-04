import { expect, test, vi } from 'vitest'
import { validateTokenDraft } from '../deployment/token'
import { trendFixtures } from './fixture'
import { createTrendMonitor, DEFAULT_TREND_FILTERS, filterTrends, growthPercent } from './monitor'

const NOW = Date.UTC(2026, 11, 2, 12)

test('preloads all fixture trends in recency order with usable paired suggestions', () => {
  const monitor = createTrendMonitor([...trendFixtures].reverse(), () => NOW)
  const { trends, activity } = monitor.snapshot()
  expect(trends.map(trend => trend.id)).toEqual(trendFixtures.map(trend => trend.id))
  expect(trends[0].timestamp).toBe(NOW)
  expect(trends.at(-1)?.timestamp).toBe(NOW - 2_992 * 60_000)
  expect(activity[0].message).toBe('Loaded 13 monitored trends.')
  expect(trends.find(trend => trend.id === 'amlo')).toMatchObject({
    title: 'AMLO ¡Ahí están las masacres!, je, je',
    suggestions: [{ name: 'AMLO Masacres', ticker: 'AMLO' }],
  })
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

  expect(ids({})).toHaveLength(13)
  expect(ids({ keywords: 'MOGGING, #Clavicular, tiktok' })).toEqual(['clavicular'])
  expect(ids({ keywords: 'gta mukbang' })).toEqual([])
  expect(ids({ minTweets: 17_200 })).toEqual(['67', 'gta-6', 'speed'])
  expect(ids({ minGrowth: 100 })).toEqual(['clavicular', '67', 'kirkified-iron-man', 'speed', 'gilla', 'amlo'])
  expect(ids({ ageMinutes: 39 })).toEqual(['clavicular', '67', 'cuffem'])
  expect(ids({ ageMinutes: 1440 })).toHaveLength(11)
  expect(ids({ ageMinutes: 60, minTweets: 2000, minGrowth: 35, keywords: 'streamer' })).toEqual(['clavicular'])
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
  expect(updated.trends[0]).toMatchObject({ tweetCount: 8643, baselineTweetCount: 4000, keywords: { clav: 6396 } })
  expect(growthPercent(updated.trends[0])).toBeCloseTo(116.075)
  expect(updated.activity[0].message).toBe('Updated 13 monitored trends')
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
  time += 61 * 60_000
  monitor.tick()
  expect(monitor.snapshot().trends).toBe(frozen)
  expect(filterTrends(frozen, { ...DEFAULT_TREND_FILTERS, ageMinutes: 60 }, monitor.snapshot().asOf)).toEqual([])
  monitor.logDeployment('Quote ready for AMLO Masacres (AMLO).')
  monitor.setMonitoring(true)
  monitor.tick()
  expect(monitor.snapshot().activity.slice(0, 4).map(item => item.source)).toEqual(['monitor', 'monitor', 'deployment', 'monitor'])
  expect(monitor.snapshot().trends[0].tweetCount).toBeGreaterThan(frozen[0].tweetCount)
  expect(notify).toHaveBeenCalledTimes(5)
  stop()
  monitor.tick()
  expect(notify).toHaveBeenCalledTimes(5)
})

test('reset restores fixture counts and recency, clears activity, and preserves the monitoring choice', () => {
  let time = NOW
  const monitor = createTrendMonitor(trendFixtures, () => time, () => 0.5)
  time += 12_000
  monitor.tick()
  monitor.logDeployment('A previous demo deployment.')
  monitor.setMonitoring(false)
  monitor.reset()
  const { trends, activity, monitoring } = monitor.snapshot()
  expect(trends[0]).toMatchObject({ timestamp: time, tweetCount: trendFixtures[0].tweetCount })
  expect(activity.map(item => item.message)).toEqual(['Loaded 13 monitored trends.'])
  expect(monitoring).toBe(false)
})

test('activity retains the full session history in newest-first order', () => {
  const monitor = createTrendMonitor(trendFixtures, () => NOW)
  for (let index = 1; index <= 80; index += 1) monitor.logDeployment(`Deployment ${index}`)

  const { activity } = monitor.snapshot()
  expect(activity).toHaveLength(81)
  expect(activity[0].message).toBe('Deployment 80')
  expect(activity.at(-1)?.message).toBe('Loaded 13 monitored trends.')
})
