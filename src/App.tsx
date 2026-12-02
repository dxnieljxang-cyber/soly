import { DEVNET_RPC_URL } from './core/blockchain/network'
import { WalletConsole } from './WalletConsole'

export function App() {
  return (
    <main>
      <h1>Soly Test Console</h1>
      <dl>
        <dt>Configured network</dt>
        <dd>Solana devnet</dd>
        <dt>RPC endpoint</dt>
        <dd><code>{DEVNET_RPC_URL}</code></dd>
      </dl>
      <WalletConsole />
    </main>
  )
}
