import { useEffect, useRef, useState } from 'react'
import type { Address } from '@solana/kit'
import { TradeConsole } from './TradeConsole'
import { devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import type { DeploymentReceipt } from './core/deployment/token'
import { isActivePosition, positionPerformance, REFERENCE_USD_PER_SOL } from './core/holdings/portfolio'
import { formatTokens, INITIAL_RESERVES } from './core/market/curve'
import { marketKey, sessionMarkets } from './core/market/runtime'
import { readExecutionHoldings } from './core/settlement/accounts'
import type { TradeReceipt } from './core/settlement/trade'
import type { LocalAccount } from './core/storage/account'
import { readTrades, saveTrade } from './core/storage/trades'
import { formatSol } from './core/wallet/amount'

interface Props {
  account: LocalAccount
  tokens: readonly DeploymentReceipt[]
  deployments: readonly DeploymentReceipt[]
  executionSol?: bigint
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
  onTradeBusy: (busy: boolean) => void
}

const sol = (amount: bigint | null | undefined) => amount == null ? 'Unavailable' : `${formatSol(amount)} SOL`

function addKnown(values: readonly (bigint | null)[]) {
  let total = 0n
  for (const value of values) {
    if (value === null) return null
    total += value
  }
  return total
}

export function HoldingsConsole({ account, tokens, deployments, executionSol, requireCurrent, refreshWallet, onTradeBusy }: Props) {
  const [amounts, setAmounts] = useState(new Map<Address, bigint>())
  const [, setMarketUpdate] = useState(0)
  const [trades, setTrades] = useState<TradeReceipt[]>([])
  const [status, setStatus] = useState('')
  const [balanceError, setBalanceError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [tradeBusy, setTradeBusy] = useState(false)
  const request = useRef(0)
  const tradeInFlight = useRef(false)
  const { owner } = account

  function refreshHoldings() {
    if (tradeInFlight.current) return
    const current = ++request.current
    const resetVersion = sessionMarkets.resetVersion(owner)
    const stale = () => request.current !== current || sessionMarkets.resetVersion(owner) !== resetVersion
    return readExecutionHoldings(devnetRpc, account.execution.signer.address, tokens).then(balances => {
      if (stale()) return
      requireCurrent()
      for (const [mint, amount] of balances) {
        const key = sessionMarkets.register(owner, mint)
        sessionMarkets.setExecutionBalance(key, amount)
      }
      setAmounts(balances)
      setBalanceError('')
    }).catch(error => {
      if (stale()) return
      setBalanceError(error instanceof WalletError ? error.message : 'Devnet token balances could not be refreshed.')
    })
  }

  function tradeBusyChanged(busy: boolean) {
    if (busy) request.current += 1
    tradeInFlight.current = busy
    setTradeBusy(busy)
    onTradeBusy(busy)
  }

  useEffect(() => {
    const off = tokens.map(token => sessionMarkets.subscribe(marketKey(owner, token.mint), () => setMarketUpdate(value => value + 1)))
    void refreshHoldings()
    const interval = window.setInterval(() => void refreshHoldings(), 15_000)
    return () => {
      request.current += 1
      for (const unsubscribe of off) unsubscribe()
      window.clearInterval(interval)
    }
  }, [tokens, account, requireCurrent])

  useEffect(() => {
    try {
      setTrades(readTrades(window.localStorage, owner))
      setHistoryLoaded(true)
    } catch {
      setHistoryError('Soly could not load the saved trades for this wallet.')
    }
  }, [owner])

  function settled(receipt: TradeReceipt, amount: bigint) {
    request.current += 1
    setAmounts(previous => new Map(previous).set(receipt.mint, amount))
    setTrades(previous => [receipt, ...previous.filter(trade => trade.signature !== receipt.signature)])
    setStatus('Trade finalized. Soly verified both transfers and the network fee.')
    try {
      saveTrade(window.localStorage, owner, receipt)
    } catch {
      setHistoryError('Soly could not save this trade in this browser. Copy its Explorer link.')
    }
  }

  const positions = tokens.map(token => {
    const snapshot = sessionMarkets.snapshot(marketKey(owner, token.mint))
    const reserves = snapshot?.reserves ?? INITIAL_RESERVES
    const amount = amounts.get(token.mint)
    const active = amount !== undefined && isActivePosition(amount, reserves)
    const performance = positionPerformance(BigInt(token.creatorAmount), amount, reserves, trades.filter(trade => trade.mint === token.mint))
    return { token, amount, active, graduated: snapshot?.graduatedAt != null, performance }
  })
  const active = positions.filter(position => position.active)
  const tokenValue = addKnown(positions.map(position => position.performance.value))
  const totalValue = tokenValue === null || executionSol === undefined ? null : tokenValue + executionSol
  const hasLedger = historyLoaded || positions.length === 0
  const basis = hasLedger ? addKnown(positions.map(position => position.performance.basis)) : null
  const realized = hasLedger ? addKnown(positions.map(position => position.performance.realized)) : null
  const unrealized = hasLedger ? addKnown(positions.map(position => position.performance.unrealized)) : null
  const cashFlow = hasLedger ? positions.reduce((sum, position) => sum + position.performance.cashFlow, 0n) : null

  return (
    <section aria-labelledby="holdings-title">
      <h2 id="holdings-title">Holdings</h2>
      <dl>
        <dt>Available devnet SOL</dt><dd>{sol(executionSol)}</dd>
        <dt>Estimated token value</dt><dd>{sol(tokenValue)}</dd>
        <dt>Combined reference portfolio value</dt><dd>{sol(totalValue)}</dd>
        <dt>Reference cost basis</dt><dd>{sol(basis)}</dd>
        <dt>Reference realized P&amp;L</dt><dd>{sol(realized)}</dd>
        <dt>Reference unrealized P&amp;L</dt><dd>{sol(unrealized)}</dd>
        <dt>Actual net SOL from confirmed trades in this demo</dt><dd>{sol(cashFlow)}</dd>
        <dt>Active positions</dt><dd>{active.length}</dd>
        <dt>Graduated active positions</dt><dd>{active.filter(position => position.graduated).length}</dd>
      </dl>
      <p>Reference values use simulated prices and the launch value of creator tokens. The actual trade total includes network fees.</p>
      <p>Positions at or below a simulated $0.01 are archived using a fixed ${REFERENCE_USD_PER_SOL} per SOL reference rate.</p>
      {(realized === null || unrealized === null) && <p>Reference P&amp;L requires live balances that agree with Soly’s saved allocations and trades.</p>}
      {balanceError && <p role="status">{balanceError}</p>}
      {tokens.length > 0 && <button type="button" disabled={tradeBusy} onClick={() => void refreshHoldings()}>Refresh holdings balances</button>}
      {active.length === 0 ? <p>No active positions.</p> : <ul>{active.map(({ token, amount, performance }) => (
        <li key={token.mint}>
          <strong>{token.name} ({token.ticker})</strong> · {formatTokens(amount!)} tokens · Estimated value {sol(performance.value)}
          {' · '}<a href={devnetExplorer('address', token.mint)} target="_blank" rel="noreferrer">Mint address</a>
        </li>
      ))}</ul>}
      <TradeConsole tokens={active.map(position => position.token)} account={account} requireCurrent={requireCurrent}
        refreshWallet={refreshWallet} onBusy={tradeBusyChanged} onSettled={settled} />
      {status && <p role="status">{status}</p>}
      <h3>Confirmed trades</h3>
      {historyError && <p role="status">{historyError}</p>}
      {trades.length === 0 ? <p>No confirmed trades saved.</p> : <ul>{trades.map(trade => <li key={trade.signature}>
        {trade.direction === 'buy' ? 'Buy' : 'Sell'} · {formatTokens(BigInt(trade.tokenAmount))} {deployments.find(token => token.mint === trade.mint)?.ticker ?? trade.mint}
        {' · '}{sol(BigInt(trade.solAmount))} · Fee {sol(BigInt(trade.fee))}
        {' · '}<a href={devnetExplorer('tx', trade.signature)} target="_blank" rel="noreferrer">Transaction</a>
      </li>)}</ul>}
    </section>
  )
}
