import { useEffect, useRef, useState } from 'react'
import type { Address } from '@solana/kit'
import { CompactNumber } from './CompactNumber'
import { TradeConsole } from './TradeConsole'
import { devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import type { DeploymentReceipt } from './core/deployment/token'
import { formatPnlPercent, positionPerformance } from './core/holdings/portfolio'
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
  executionSol?: bigint
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
  onTradeBusy: (busy: boolean) => void
}

const sol = (amount: bigint | null | undefined) => amount == null ? 'Unavailable' : <><CompactNumber value={formatSol(amount)} /> SOL</>

function Pnl({ amount, basis }: { amount: bigint | null; basis: bigint | null }) {
  if (amount === null) return 'Unavailable'
  const percent = formatPnlPercent(amount, basis)
  const color = amount > 0n ? 'pnl-positive' : amount < 0n ? 'pnl-negative' : undefined
  return <span className={color}>{amount > 0n ? '+' : ''}{sol(amount)}{percent && ` (${percent})`}</span>
}

function addKnown(values: readonly (bigint | null)[]) {
  let total = 0n
  for (const value of values) {
    if (value === null) return null
    total += value
  }
  return total
}

export function HoldingsConsole({ account, tokens, executionSol, requireCurrent, refreshWallet, onTradeBusy }: Props) {
  const [amounts, setAmounts] = useState(new Map<Address, bigint>())
  const [, setMarketUpdate] = useState(0)
  const [trades, setTrades] = useState<TradeReceipt[]>([])
  const [lastSettlement, setLastSettlement] = useState<TradeReceipt['signature']>()
  const [balanceError, setBalanceError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [tradeBusy, setTradeBusy] = useState(false)
  const [selectedMint, setSelectedMint] = useState<Address>()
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
      for (const mint of balances.keys()) sessionMarkets.register(owner, mint)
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
    setLastSettlement(receipt.signature)
    try {
      saveTrade(window.localStorage, owner, receipt)
    } catch {
      setHistoryError('Soly could not save this trade in this browser. Copy its Explorer link.')
    }
  }

  const demoTickers = new Map(tokens.map(token => [token.mint, token.ticker]))
  const demoTrades = trades.filter(trade => demoTickers.has(trade.mint))
  const positions = tokens.map(token => {
    const snapshot = sessionMarkets.snapshot(marketKey(owner, token.mint))
    const reserves = snapshot?.reserves ?? INITIAL_RESERVES
    const amount = amounts.get(token.mint)
    const performance = positionPerformance(BigInt(token.creatorAmount), amount, reserves, demoTrades.filter(trade => trade.mint === token.mint))
    return { token, amount, graduated: snapshot?.graduatedAt != null, performance }
  })

  useEffect(() => {
    for (const { token, amount, performance } of positions) {
      if (amount !== undefined) sessionMarkets.setPositionClosed(marketKey(owner, token.mint), performance.closed)
    }
  }, [positions, owner])

  const active = positions.filter(position => !position.performance.closed)
  const selected = (active.find(position => position.token.mint === selectedMint) ?? active[0])?.token
  const tokenValue = addKnown(positions.map(position => position.performance.value))
  const totalValue = tokenValue === null || executionSol === undefined ? null : tokenValue + executionSol
  const hasLedger = historyLoaded || positions.length === 0
  const basis = hasLedger ? addKnown(positions.map(position => position.performance.basis)) : null
  const realized = hasLedger ? addKnown(positions.map(position => position.performance.realized)) : null
  const realizedBasis = hasLedger ? addKnown(positions.map(position => position.performance.realizedBasis)) : null
  const unrealized = hasLedger ? addKnown(positions.map(position => position.performance.unrealized)) : null
  const cashFlow = hasLedger ? positions.reduce((sum, position) => sum + position.performance.cashFlow, 0n) : null

  return (
    <section aria-labelledby="holdings-title">
      <h2 id="holdings-title" className="workspace-title">Holdings</h2>
      <div className="panel-stack">
        <section className="panel" aria-labelledby="portfolio-title">
          <h3 id="portfolio-title">Portfolio</h3>
          <dl className="metric-grid">
            <div><dt>Available devnet SOL</dt><dd>{sol(executionSol)}</dd></div>
            <div><dt>Estimated token value</dt><dd>{sol(tokenValue)}</dd></div>
            <div><dt>Combined reference portfolio value</dt><dd>{sol(totalValue)}</dd></div>
            <div><dt>Reference realized P&amp;L</dt><dd><Pnl amount={realized} basis={realizedBasis} /></dd></div>
            <div><dt>Reference unrealized P&amp;L</dt><dd><Pnl amount={unrealized} basis={basis} /></dd></div>
            <div><dt>Actual net SOL from confirmed trades in this demo</dt><dd>{sol(cashFlow)}</dd></div>
          </dl>
          <details>
            <summary>Portfolio details</summary>
            <dl className="metric-grid">
              <div><dt>Reference cost basis</dt><dd>{sol(basis)}</dd></div>
              <div><dt>Active positions</dt><dd>{active.length}</dd></div>
              <div><dt>Graduated active positions</dt><dd>{active.filter(position => position.graduated).length}</dd></div>
            </dl>
            <p>Reference values use simulated prices and the launch value of creator tokens. The actual trade total includes network fees.</p>
          </details>
          {(realized === null || unrealized === null) && <p>Reference P&amp;L requires live balances that agree with Soly’s saved allocations and trades.</p>}
        </section>
        <div className="holdings-grid" data-has-positions={active.length > 0}>
          <section className="panel positions-panel" aria-labelledby="positions-title">
            <h3 id="positions-title">Positions</h3>
            {balanceError && <p role="status">{balanceError}</p>}
            {tokens.length > 0 && <p><button type="button" disabled={tradeBusy} onClick={() => void refreshHoldings()}>Refresh holdings balances</button></p>}
            {active.length === 0 ? <p>No active positions.</p> : <ul className="positions">{active.map(({ token, amount, performance }) => (
              <li key={token.mint}>
                <button type="button" aria-pressed={token.mint === selected?.mint} disabled={tradeBusy} onClick={() => setSelectedMint(token.mint)}>
                  {token.name} ({token.ticker})
                </button>
                <dl className="position-stats">
                  <dt>Tokens</dt><dd>{amount === undefined ? 'Unavailable' : <CompactNumber value={formatTokens(amount)} />}</dd>
                  <dt>Est. value</dt><dd>{sol(performance.value)}</dd>
                  <dt>Open P&amp;L</dt><dd><Pnl amount={performance.unrealized} basis={performance.basis} /></dd>
                </dl>
              </li>
            ))}</ul>}
          </section>
          <TradeConsole token={selected} account={account} requireCurrent={requireCurrent}
            refreshWallet={refreshWallet} onBusy={tradeBusyChanged} onSettled={settled} />
        </div>
        <section className="panel" aria-labelledby="confirmed-trades-title">
          <h3 id="confirmed-trades-title">Confirmed trades</h3>
          {demoTrades.some(trade => trade.signature === lastSettlement) && <p role="status">Trade finalized. Soly verified both transfers and the network fee.</p>}
          {historyError && <p role="status">{historyError}</p>}
          {demoTrades.length === 0 ? <p>No confirmed trades in this demo.</p> : <ul className="ledger-list">{demoTrades.map(trade => <li key={trade.signature}>
            {trade.direction === 'buy' ? 'Buy' : 'Sell'} · <CompactNumber value={formatTokens(BigInt(trade.tokenAmount))} /> {demoTickers.get(trade.mint)}
            {' · '}{sol(BigInt(trade.solAmount))} · Fee {sol(BigInt(trade.fee))}
            {' · '}<a href={devnetExplorer('tx', trade.signature)} target="_blank" rel="noreferrer">Transaction</a>
          </li>)}</ul>}
        </section>
      </div>
    </section>
  )
}
