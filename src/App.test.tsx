import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'
import { TrendMonitor } from './TrendMonitor'
import { createTrendMonitor, DEFAULT_TREND_FILTERS } from './core/trends/monitor'

test('the signed-out dashboard shows devnet and navigation while gating the signed-in workspace', () => {
  const html = renderToStaticMarkup(<App />)

  expect(html).toMatch(/<h1 class="brand" aria-label="SOLY"><img[^>]*soly-mark\.svg/)
  expect(html).toContain('class="brand-wordmark"')
  expect(html).toContain('Solana devnet')
  expect(html).toContain('aria-label="Dashboard"')
  expect(html).toMatch(/disabled="" aria-current="page">.*Monitor<\/button>/)
  expect(html).toMatch(/>Holdings<\/button>.*>Activity<\/button>.*>Settings<\/button>/)
  expect(html).toContain('Connect Phantom')
  expect(html).not.toContain('monitor-title')
  expect(html).not.toContain('Trend watchlist')
})

test('Monitor renders all 13 manufactured trends when opened', () => {
  const html = renderToStaticMarkup(<TrendMonitor monitor={createTrendMonitor()} filters={DEFAULT_TREND_FILTERS}
    setFilters={() => {}} onDeploy={() => {}} deploymentBusy={false} />)
  expect(html).toContain('13 of 13 trends')
})
