import { useState, useSyncExternalStore } from 'react'
import {
  DEFAULT_TREND_FILTERS, filterTrends, growthPercent, type TrendFilters, type TrendMonitorRuntime, type TrendSelection,
} from './core/trends/monitor'

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const clockTime = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
const countFormat = new Intl.NumberFormat('en-US')
const optionalNumber = (value: string) => value === '' ? null : Number(value)

export function TrendMonitor({ monitor, filters, setFilters, onDeploy, deploymentBusy }: {
  monitor: TrendMonitorRuntime
  filters: TrendFilters
  setFilters: (filters: TrendFilters) => void
  onDeploy: (trend: TrendSelection) => void
  deploymentBusy: boolean
}) {
  const snapshot = useSyncExternalStore(monitor.subscribe, monitor.snapshot, monitor.snapshot)
  const [recent, setRecent] = useState('')
  const trends = filterTrends(snapshot.trends, filters, snapshot.asOf)
  const selected = trends.some(trend => trend.id === recent) ? recent : ''

  function jumpToTrend(id: string) {
    setRecent(id)
    if (id) document.getElementById(`trend-${id}`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <section aria-labelledby="monitor-title">
      <h2 id="monitor-title">Monitor</h2>
      <p>Sample Twitter trends · Simulated tweet counts</p>
      <button type="button" onClick={() => monitor.setMonitoring(!snapshot.monitoring)}>
        {snapshot.monitoring ? 'Stop monitoring' : 'Start monitoring'}
      </button>
      <fieldset id="trend-filters">
        <legend>Filter trends</legend>
        <p>
          <label>Minimum tweet count <input type="number" min={0} step={1} value={filters.minTweets ?? ''}
            onChange={event => setFilters({ ...filters, minTweets: optionalNumber(event.target.value) })} /></label>
        </p>
        <p>
          <label>Keywords <input value={filters.keywords} placeholder="e.g. coffee campus"
            onChange={event => setFilters({ ...filters, keywords: event.target.value })} /></label>
        </p>
        <p>
          <label>Minimum growth (%) <input type="number" min={-100} step="any" value={filters.minGrowth ?? ''}
            onChange={event => setFilters({ ...filters, minGrowth: optionalNumber(event.target.value) })} /></label>
        </p>
        <p>
          <label>Time window <select value={filters.ageMinutes ?? ''} onChange={event => setFilters({ ...filters, ageMinutes: optionalNumber(event.target.value) })}>
            <option value="">All dates</option>
            <option value={60}>Last hour</option>
            <option value={1440}>Last 24 hours</option>
            <option value={10_080}>Last 7 days</option>
          </select></label>
          {' '}<button type="button" onClick={() => setFilters(DEFAULT_TREND_FILTERS)}>Clear filters</button>
        </p>
      </fieldset>
      <p>
        <label>Recent trends <select value={selected} onChange={event => jumpToTrend(event.target.value)}>
          <option value="">Jump to a trend</option>
          {trends.map(trend => <option key={trend.id} value={trend.id}>{trend.title}</option>)}
        </select></label>
      </p>
      <p>{trends.length} of {snapshot.trends.length} trends</p>
      {trends.map(trend => (
        <article key={trend.id} id={`trend-${trend.id}`}>
          <h3>{trend.title}</h3>
          <p><time dateTime={new Date(trend.timestamp).toISOString()}>{dateTime.format(trend.timestamp)}</time>
            {' · '}{countFormat.format(trend.tweetCount)} tweets · {growthPercent(trend).toFixed(1)}% growth</p>
          <p>{trend.hashtags.join(' ')}</p>
          <p>Keyword counts · {Object.entries(trend.keywords).map(([keyword, count]) => `${keyword} ${countFormat.format(count)}`).join(' · ')}</p>
          <button type="button" aria-label={`Deploy from ${trend.title}`} disabled={deploymentBusy} onClick={() => onDeploy(trend)}>Deploy</button>
        </article>
      ))}
      {trends.length === 0 && <p>No trends match these filters.</p>}
      <h3>Activity feed</h3>
      <ul>{snapshot.activity.slice(0, 8).map(item => (
        <li key={item.id}>
          <time dateTime={new Date(item.time).toISOString()}>{clockTime.format(item.time)}</time>
          {' · '}{item.source === 'monitor' ? 'Monitor' : 'Deployment'} · {item.message}
        </li>
      ))}</ul>
    </section>
  )
}
