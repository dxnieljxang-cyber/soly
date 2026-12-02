import { useEffect, useState } from 'react'
import type { DeploymentSelection } from './DeploymentConsole'
import { DEVNET_RPC_URL } from './core/blockchain/network'
import { TREND_UPDATE_MS, trendMonitor, type TrendSelection } from './core/trends/monitor'
import { TrendMonitor } from './TrendMonitor'
import { WalletConsole } from './WalletConsole'

export function App() {
  const [selectedTrend, setSelectedTrend] = useState<DeploymentSelection>()
  const [deploymentBusy, setDeploymentBusy] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(trendMonitor.tick, TREND_UPDATE_MS)
    return () => window.clearInterval(timer)
  }, [])

  function selectTrend(trend: TrendSelection) {
    setSelectedTrend(previous => ({
      id: trend.id, title: trend.title, suggestions: trend.suggestions, revision: (previous?.revision ?? 0) + 1,
    }))
    trendMonitor.logDeployment(`Selected ${trend.title} for deployment.`)
  }

  return (
    <main>
      <h1>Soly Test Console</h1>
      <dl>
        <dt>Configured network</dt>
        <dd>Solana devnet</dd>
        <dt>RPC endpoint</dt>
        <dd><code>{DEVNET_RPC_URL}</code></dd>
      </dl>
      <TrendMonitor onDeploy={selectTrend} deploymentBusy={deploymentBusy} />
      <WalletConsole selectedTrend={selectedTrend} setDeploymentBusy={setDeploymentBusy} />
    </main>
  )
}
