import { useState } from 'react'
import type { Address } from '@solana/kit'
import { CompactNumber } from './CompactNumber'
import { devnetExplorer } from './core/blockchain/network'
import type { DeploymentReceipt } from './core/deployment/token'
import { formatTokens } from './core/market/curve'
import type { TradeReceipt } from './core/settlement/trade'
import { recordKey, type WalletRecord } from './core/storage/account'
import { formatSol } from './core/wallet/amount'

const activityDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const sol = (lamports: bigint) => <><CompactNumber value={formatSol(lamports)} /> SOL</>
const shortAddress = (address: Address) => `${address.slice(0, 5)}…${address.slice(-5)}`

interface Props {
  trades: readonly TradeReceipt[]
  deployments: readonly DeploymentReceipt[]
  sessionMints: ReadonlySet<Address>
  walletHistory: readonly WalletRecord[]
  walletResetTime?: number
  executionAddress: Address
  tradeError: string
  walletError: string
  refreshing: boolean
  onRefresh: () => void
}

export function ActivityConsole({ trades, deployments, sessionMints, walletHistory, walletResetTime, executionAddress,
  tradeError, walletError, refreshing, onRefresh }: Props) {
  const [scope, setScope] = useState('session')
  const [walletScope, setWalletScope] = useState('session')
  const tokens = new Map(deployments.map(token => [token.mint, token]))
  const visibleTrades = scope === 'all' ? trades : trades.filter(trade => sessionMints.has(trade.mint))
  const visibleMovements = walletScope === 'all' || walletResetTime === undefined
    ? walletHistory
    : walletHistory.filter(record => record.blockTime !== null && record.blockTime > walletResetTime)

  return (
    <section className="activity-workspace" aria-labelledby="activity-title">
      <h2 id="activity-title" className="workspace-title">Activity</h2>
      <div className="activity-grid">
        <section className="panel activity-panel" aria-labelledby="receipt-list-title">
          <header className="activity-header">
            <h3 id="receipt-list-title">Trade receipts</h3>
            <select aria-label="Trade history range" value={scope} onChange={event => setScope(event.target.value)}>
              <option value="session">This session</option>
              <option value="all">All saved</option>
            </select>
          </header>
          {tradeError && <p role="status">{tradeError}</p>}
          <div className="activity-scroll" role="region" aria-label="Trade receipt history" tabIndex={visibleTrades.length ? 0 : undefined}>
            {visibleTrades.length ? (
              <ol className="ledger-list">
                {visibleTrades.map(trade => {
                  const token = tokens.get(trade.mint)
                  const sold = trade.direction === 'sell'
                  const gross = BigInt(trade.solAmount)
                  const fee = BigInt(trade.fee)
                  return (
                    <li key={trade.signature} className="receipt-row">
                      <div className="receipt-heading">
                        <p><span className={sold ? 'pnl-negative' : 'pnl-positive'}>{sold ? 'Sold' : 'Bought'}</span>{' '}
                          <CompactNumber value={formatTokens(BigInt(trade.tokenAmount))} />{' '}
                          {token?.ticker ?? 'tokens'} for {sol(gross)}</p>
                        <a href={devnetExplorer('tx', trade.signature)} target="_blank" rel="noreferrer">Transaction</a>
                      </div>
                      <dl className="receipt-meta">
                        <div><dt>Token</dt><dd><a href={devnetExplorer('address', trade.mint)} target="_blank" rel="noreferrer" title={trade.mint}>
                          {token?.name ?? shortAddress(trade.mint)}
                        </a></dd></div>
                        <div><dt>Network fee</dt><dd>{sol(fee)}</dd></div>
                        <div><dt>{sold ? 'Net received' : 'Total paid'}</dt><dd>{sol(sold ? gross - fee : gross + fee)}</dd></div>
                        <div><dt>Slot</dt><dd>{trade.slot}</dd></div>
                      </dl>
                    </li>
                  )
                })}
              </ol>
            ) : <p className="activity-empty">{scope === 'session' ? 'No confirmed trades this session.' : 'No saved trade receipts.'}</p>}
          </div>
        </section>
        <section className="panel activity-panel" aria-labelledby="wallet-activity-title">
          <header className="activity-header">
            <h3 id="wallet-activity-title">Wallet movements</h3>
            <div className="wallet-activity-actions">
              {walletResetTime !== undefined && (
                <select aria-label="Wallet activity range" value={walletScope} onChange={event => setWalletScope(event.target.value)}>
                  <option value="session">Since reset</option>
                  <option value="all">All saved</option>
                </select>
              )}
              <button type="button" disabled={refreshing} onClick={onRefresh}>{refreshing ? 'Refreshing…' : 'Refresh wallet activity'}</button>
            </div>
          </header>
          {walletError && <p role="status">{walletError}</p>}
          <div className="activity-scroll" role="region" aria-label="Wallet movement history" tabIndex={visibleMovements.length ? 0 : undefined}>
            {visibleMovements.length ? (
              <ol className="ledger-list wallet-movements">
                {visibleMovements.map(record => {
                  const change = BigInt(record.change)
                  const label = record.wallet === executionAddress ? 'Execution' : 'Treasury'
                  const date = record.blockTime === null ? undefined : new Date(record.blockTime * 1000)
                  return (
                    <li key={recordKey(record)} className="receipt-row">
                      <div className="receipt-heading">
                        <p>{label}{' · '}
                          <span className={change > 0n ? 'pnl-positive' : change < 0n ? 'pnl-negative' : undefined}>
                            {change > 0n ? '+' : ''}{sol(change)}
                          </span>
                        </p>
                        <a href={devnetExplorer('tx', record.signature)} target="_blank" rel="noreferrer">Transaction</a>
                      </div>
                      <dl className="receipt-meta">
                        <div><dt>Slot</dt><dd>{record.slot}</dd></div>
                        {date && Number.isFinite(date.getTime()) && (
                          <div><dt>Confirmed</dt><dd><time dateTime={date.toISOString()}>{activityDate.format(date)}</time></dd></div>
                        )}
                        {record.fee !== '0' && <div><dt>Network fee</dt><dd>{sol(BigInt(record.fee))}</dd></div>}
                      </dl>
                    </li>
                  )
                })}
              </ol>
            ) : <p className="activity-empty">No confirmed wallet movements.</p>}
          </div>
        </section>
      </div>
    </section>
  )
}
