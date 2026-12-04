import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { CompactNumber } from './CompactNumber'
import { PriceChart } from './PriceChart'
import { devnetExplorer } from './core/blockchain/network'
import { formatTokens } from './core/market/curve'
import { marketMetrics, sessionMarkets, type MarketSnapshot } from './core/market/runtime'
import { formatSol } from './core/wallet/amount'

export function MarketPreview({ market, ticker, children }: { market: string; ticker: string; children: ReactNode }) {
  const subscribe = useCallback((listener: () => void) => sessionMarkets.subscribe(market, listener), [market])
  const read = useCallback(() => sessionMarkets.snapshot(market), [market])
  const snapshot = useSyncExternalStore(subscribe, read, () => null)
  return (
    <div className="trade-grid">
      <section className="market-panel" aria-labelledby="market-preview-title">
        <h4 id="market-preview-title">Simulated market</h4>
        {snapshot ? <PriceChart key={market} candles={snapshot.candles} /> : <p>Waiting for market data.</p>}
      </section>
      {children}
      {snapshot && <MarketDetails ticker={ticker} snapshot={snapshot} />}
    </div>
  )
}

function MarketDetails({ ticker, snapshot }: { ticker: string; snapshot: MarketSnapshot }) {
  const { price, marketCapLamports, liquidityLamports, progress } = marketMetrics(snapshot)

  return (
    <section className="market-details" aria-label="Simulated market details">
      <dl className="metric-grid">
        <div><dt>Price</dt><dd><CompactNumber value={price} /> SOL per {ticker}</dd></div>
        <div><dt>Implied market cap</dt><dd><CompactNumber value={formatSol(marketCapLamports)} /> SOL</dd></div>
        <div><dt>Virtual liquidity</dt><dd><CompactNumber value={formatSol(liquidityLamports)} /> SOL</dd></div>
        <div><dt>Session volume</dt><dd><CompactNumber value={formatSol(snapshot.volume)} /> SOL across {snapshot.tradeCount} trades</dd></div>
        <div><dt>Virtual reserves</dt><dd><CompactNumber value={formatSol(snapshot.reserves.sol)} /> SOL · <CompactNumber value={formatTokens(snapshot.reserves.tokens)} /> {ticker}</dd></div>
        <div><dt>Simulation profile</dt><dd>{snapshot.profile}</dd></div>
      </dl>
      <p><label className="graduation">Graduation <progress value={progress} max={100} /> {progress.toFixed(2)}%</label></p>
      {snapshot.graduatedAt !== null && <>
        <p role="status">Graduated. Simulated trades now occur four times as often.</p>
        <details>
          <summary>Edit token details (preview)</summary>
          <fieldset disabled>
            <legend>Metadata preview</legend>
            <p><label>Image <input type="file" accept="image/*" /></label></p>
            <p><label>Description <textarea /></label></p>
            <p><label>X / Twitter <input type="url" /></label></p>
            <p><label>Telegram <input type="url" /></label></p>
            <p><label>Website <input type="url" /></label></p>
            <button type="button">Save</button>
          </fieldset>
        </details>
      </>}
      <h4>Recent trades</h4>
      {snapshot.events.length === 0 ? <p>Waiting for the first trade.</p> : (
        <ul className="ledger-list">{snapshot.events.slice(-6).reverse().map(event => (
          <li key={event.sequence}>
            {event.source === 'simulated' ? 'Simulated' : 'Settled on devnet'} {event.quote.direction} · <CompactNumber value={formatTokens(event.quote.tokenAmount)} /> {ticker} · <CompactNumber value={formatSol(event.quote.solAmount)} /> SOL
            {event.source === 'settled' && <> · <a href={devnetExplorer('tx', event.signature)} target="_blank" rel="noreferrer">Transaction</a></>}
          </li>
        ))}</ul>
      )}
    </section>
  )
}
