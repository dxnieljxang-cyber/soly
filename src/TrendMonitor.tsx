import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  DEFAULT_TREND_FILTERS, filterTrends, growthPercent, type TrendFilters, type TrendMonitorRuntime, type TrendSelection,
} from './core/trends/monitor'

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const clockTime = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
const countFormat = new Intl.NumberFormat('en-US')
const ACTIVITY_PAGE_SIZE = 24
const optionalNumber = (value: string) => value === '' ? null : Number(value)
const nearLatest = (feed: HTMLDivElement) => feed.scrollHeight - feed.clientHeight - feed.scrollTop <= 24

interface FeedJump { id: string }

function UpwardFeed({ label, children, loadOlder, jump }: {
  label: string
  children: ReactNode
  loadOlder?: () => void
  jump?: FeedJump
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const prependAnchor = useRef<number>(undefined)
  const [showJump, setShowJump] = useState(false)

  useLayoutEffect(() => {
    const feed = viewport.current
    if (!feed) return
    const keepLatest = () => {
      if (followLatest.current && feed.clientHeight > 0) feed.scrollTop = feed.scrollHeight
    }
    keepLatest()
    const resize = new ResizeObserver(keepLatest)
    resize.observe(feed)
    return () => resize.disconnect()
  }, [])

  useLayoutEffect(() => {
    const feed = viewport.current
    if (!feed || feed.clientHeight === 0) return
    if (feed.scrollHeight <= feed.clientHeight) {
      followLatest.current = true
      setShowJump(false)
    }
    if (prependAnchor.current !== undefined) {
      feed.scrollTop = feed.scrollHeight - prependAnchor.current
      prependAnchor.current = undefined
    } else if (followLatest.current) {
      feed.scrollTop = feed.scrollHeight
    }
  }, [children])

  useLayoutEffect(() => {
    const feed = viewport.current
    const target = jump && document.getElementById(jump.id)
    if (!feed?.clientHeight || !target || !feed.contains(target)) return
    feed.scrollTop += target.getBoundingClientRect().top - feed.getBoundingClientRect().top - 8
    followLatest.current = nearLatest(feed)
    setShowJump(!followLatest.current)
  }, [jump])

  return <div className="feed-frame">
    <div className="feed-viewport" ref={viewport} tabIndex={0} role="region" aria-label={label} onScroll={event => {
      const feed = event.currentTarget
      if (feed.clientHeight === 0) return
      followLatest.current = nearLatest(feed)
      setShowJump(!followLatest.current)
      if (loadOlder && feed.scrollTop <= 32 && !followLatest.current && prependAnchor.current === undefined) {
        prependAnchor.current = feed.scrollHeight - feed.scrollTop
        loadOlder()
      }
    }}>
      {children}
    </div>
    {showJump && <button type="button" className="feed-latest" onClick={() => {
      const feed = viewport.current
      if (!feed) return
      followLatest.current = true
      feed.scrollTop = feed.scrollHeight
      feed.focus({ preventScroll: true })
      setShowJump(false)
    }}>Jump to latest</button>}
  </div>
}

interface FilterProps {
  filters: TrendFilters
  setFilters: (filters: TrendFilters) => void
}

export function TrendFilterFields({ filters, setFilters }: FilterProps) {
  return (
    <fieldset className="filter-fields">
      <legend>Trend filters</legend>
      <label>Minimum tweet count <input type="number" min={0} step={1} value={filters.minTweets ?? ''}
        onChange={event => setFilters({ ...filters, minTweets: optionalNumber(event.target.value) })} /></label>
      <label>Keywords <input value={filters.keywords} placeholder="e.g. coffee campus"
        onChange={event => setFilters({ ...filters, keywords: event.target.value })} /></label>
      <label>Minimum growth (%) <input type="number" min={-100} step="any" value={filters.minGrowth ?? ''}
        onChange={event => setFilters({ ...filters, minGrowth: optionalNumber(event.target.value) })} /></label>
      <label>Time window <select value={filters.ageMinutes ?? ''} onChange={event => setFilters({ ...filters, ageMinutes: optionalNumber(event.target.value) })}>
        <option value="">All dates</option>
        <option value={60}>Last hour</option>
        <option value={1440}>Last 24 hours</option>
        <option value={10_080}>Last 7 days</option>
      </select></label>
      <button type="button" onClick={() => setFilters(DEFAULT_TREND_FILTERS)}>Clear filters</button>
    </fieldset>
  )
}

export function TrendMonitor({ monitor, filters, setFilters, onDeploy, deploymentBusy }: FilterProps & {
  monitor: TrendMonitorRuntime
  onDeploy: (trend: TrendSelection) => void
  deploymentBusy: boolean
}) {
  const snapshot = useSyncExternalStore(monitor.subscribe, monitor.snapshot, monitor.snapshot)
  const [jump, setJump] = useState<FeedJump>()
  const trends = filterTrends(snapshot.trends, filters, snapshot.asOf)

  function jumpToTrend(id: string) {
    if (id) setJump({ id: `trend-${id}` })
  }

  return (
    <section className="panel monitor-channel" aria-labelledby="monitor-title">
      <header className="channel-header">
        <div><h2 id="monitor-title">Monitor</h2><p>Trend watchlist</p></div>
        <button type="button" onClick={() => monitor.setMonitoring(!snapshot.monitoring)}>
          {snapshot.monitoring ? 'Stop monitoring' : 'Start monitoring'}
        </button>
      </header>
      <TrendFilterFields filters={filters} setFilters={setFilters} />
      <div className="monitor-tools">
        <p className="feed-count">{trends.length} of {snapshot.trends.length} trends</p>
        <label>Recent trends <select value="" onChange={event => jumpToTrend(event.target.value)}>
          <option value="">Jump to a trend</option>
          {trends.map(trend => <option key={trend.id} value={trend.id}>{trend.title}</option>)}
        </select></label>
      </div>
      <UpwardFeed label="Trends feed" jump={jump}>
        {trends.length === 0 ? <p>No trends match these filters.</p> : <ol className="trend-list">{[...trends].reverse().map(trend => {
          const growth = growthPercent(trend)
          return (
            <li className="trend-row" key={trend.id} id={`trend-${trend.id}`}>
              <header className="trend-heading">
                <h3>{trend.title}</h3>
                <time dateTime={new Date(trend.timestamp).toISOString()}>{dateTime.format(trend.timestamp)}</time>
              </header>
              <button type="button" className="button-accent" aria-label={`Deploy from ${trend.title}`} disabled={deploymentBusy} onClick={() => onDeploy(trend)}>Deploy</button>
              <p className="trend-meta">
                <span>{countFormat.format(trend.tweetCount)} tweets</span>
                <span className={growth > 0 ? 'pnl-positive' : growth < 0 ? 'pnl-negative' : undefined}>{growth.toFixed(1)}% growth</span>
              </p>
              <p className="trend-tags">{trend.hashtags.join(' ')}</p>
              <p className="trend-keywords">Keyword counts · {Object.entries(trend.keywords).map(([keyword, count]) => `${keyword} ${countFormat.format(count)}`).join(' · ')}</p>
            </li>
          )
        })}</ol>}
      </UpwardFeed>
    </section>
  )
}

export function TrendActivity({ monitor }: { monitor: TrendMonitorRuntime }) {
  const snapshot = useSyncExternalStore(monitor.subscribe, monitor.snapshot, monitor.snapshot)
  const [oldestVisibleId, setOldestVisibleId] = useState<number>()
  const loadedCount = snapshot.activity.findIndex(item => item.id === oldestVisibleId) + 1
  const visibleCount = Math.max(ACTIVITY_PAGE_SIZE, loadedCount)
  const older = snapshot.activity.length > visibleCount
    ? () => setOldestVisibleId(snapshot.activity[Math.min(visibleCount + ACTIVITY_PAGE_SIZE, snapshot.activity.length) - 1].id)
    : undefined
  return (
    <section className="panel monitor-activity" aria-labelledby="monitor-activity-title">
      <h2 id="monitor-activity-title">Activity feed</h2>
      <UpwardFeed label="Monitor activity" loadOlder={older}>
        <ol className="activity-list">{snapshot.activity.slice(0, visibleCount).reverse().map(item => (
          <li key={item.id}>
            <div><strong>{item.source === 'monitor' ? 'Monitor' : 'Deployment'}</strong>{' · '}
              <time dateTime={new Date(item.time).toISOString()}>{clockTime.format(item.time)}</time></div>
            <p>{item.message}</p>
          </li>
        ))}</ol>
      </UpwardFeed>
    </section>
  )
}

export function MonitorPreferences({ monitor, filters, setFilters, save }: FilterProps & {
  monitor: TrendMonitorRuntime
  save: () => void
}) {
  const read = () => monitor.snapshot().monitoring
  const monitoring = useSyncExternalStore(monitor.subscribe, read, read)
  return (
    <section className="panel" aria-labelledby="monitor-preferences-title">
      <h3 id="monitor-preferences-title">Monitor preferences</h3>
      <p><label><input type="checkbox" checked={monitoring} onChange={event => monitor.setMonitoring(event.target.checked)} /> Update simulated tweet counts</label></p>
      <TrendFilterFields filters={filters} setFilters={setFilters} />
      <p><button type="button" className="button-primary" onClick={save}>Save Monitor preferences</button></p>
    </section>
  )
}
