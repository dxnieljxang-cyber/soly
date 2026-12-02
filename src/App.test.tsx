import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'
import { TrendMonitor } from './TrendMonitor'
import { createTrendMonitor, DEFAULT_TREND_FILTERS } from './core/trends/monitor'

test('the signed-out console shows the devnet configuration and wallet sign-in without Monitor', () => {
  const html = renderToStaticMarkup(<App />)

  expect(html).toContain('<h1>Soly Test Console</h1>')
  expect(html).toContain('<dd>Solana devnet</dd>')
  expect(html).toContain('https://api.devnet.solana.com')
  expect(html).toContain('Connect Phantom')
  expect(html).not.toContain('monitor-title')
  expect(html).not.toContain('Sample Twitter trends')
})

test('Monitor renders all 13 manufactured trends when opened', () => {
  const html = renderToStaticMarkup(<TrendMonitor monitor={createTrendMonitor()} filters={DEFAULT_TREND_FILTERS}
    setFilters={() => {}} onDeploy={() => {}} deploymentBusy={false} />)
  expect(html).toContain('13 of 13 trends')
})
