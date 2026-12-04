import { useCallback, useId, useSyncExternalStore, type ReactNode } from 'react'
import { CompactNumber } from './CompactNumber'
import { PriceChart } from './PriceChart'
import { formatTokens, priceInSol } from './core/market/curve'
import { marketMetrics, sessionMarkets, type MarketSnapshot } from './core/market/runtime'
import { formatSol } from './core/wallet/amount'

const tradeTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function participantAlias(market: string, sequence: number) {
  let seed = sequence
  for (const character of market) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619)
  let label = ''
  for (let index = 0; index < 8; index += 1) {
    seed = Math.imul(seed, 1664525) + 1013904223
    label += base58[(seed >>> 0) % base58.length]
  }
  return `${label.slice(0, 4)}…${label.slice(4)}`
}

export function MarketPreview({ market, ticker, children }: { market: string; ticker: string; children: ReactNode }) {
  const subscribe = useCallback((listener: () => void) => sessionMarkets.subscribe(market, listener), [market])
  const read = useCallback(() => sessionMarkets.snapshot(market), [market])
  const snapshot = useSyncExternalStore(subscribe, read, () => null)
  const chartHelpId = useId()
  return (
    <div className="trade-grid">
      <section className="market-panel" aria-labelledby="market-preview-title">
        <header className="chart-heading">
          <div className="chart-title">
            <h4 id="market-preview-title">Price chart</h4>
            <span id={chartHelpId}>Scroll to zoom, drag to pan, or hover for candle values.</span>
          </div>
          {snapshot?.graduatedAt != null && <span className="bond-status" role="status">Bond graduated</span>}
        </header>
        {snapshot ? <PriceChart key={market} candles={snapshot.candles} helpId={chartHelpId} /> : <p>Waiting for market data.</p>}
      </section>
      {children}
      {snapshot && <MarketDetails market={market} ticker={ticker} snapshot={snapshot} />}
    </div>
  )
}

function MarketDetails({ market, ticker, snapshot }: { market: string; ticker: string; snapshot: MarketSnapshot }) {
  const { price, marketCapLamports, liquidityLamports, progress } = marketMetrics(snapshot)
  const tape = snapshot.events.filter(event => event.source === 'simulated').reverse()

  return (
    <section className="market-details" aria-label="Market details">
      <section className="market-tape" aria-labelledby="market-tape-title">
        <h4 id="market-tape-title">Market tape</h4>
        <div className="tape-scroll" tabIndex={0} role="region" aria-labelledby="market-tape-title">
          <table>
            <thead><tr>
              <th scope="col">Time</th><th scope="col">Side</th><th scope="col">Price (SOL)</th>
              <th scope="col">{ticker}</th><th scope="col">Total SOL</th><th scope="col">Participant</th>
            </tr></thead>
            <tbody>{tape.map(event => (
              <tr key={event.sequence} className={event.quote.direction === 'buy' ? 'pnl-positive' : 'pnl-negative'}>
                <td><time dateTime={new Date(event.time).toISOString()}>{tradeTime.format(event.time)}</time></td>
                <td>{event.quote.direction === 'buy' ? 'Buy' : 'Sell'}</td>
                <td><CompactNumber value={priceInSol(event.quote.after)} /></td>
                <td><CompactNumber value={formatTokens(event.quote.tokenAmount)} /></td>
                <td><CompactNumber value={formatSol(event.quote.solAmount)} /></td>
                <td><span title="Market participant alias">{participantAlias(market, event.sequence)}</span></td>
              </tr>
            ))}</tbody>
          </table>
          {tape.length === 0 && <p>Waiting for market activity.</p>}
        </div>
      </section>
      <dl className="metric-grid">
        <div><dt>Price</dt><dd><CompactNumber value={price} /> SOL per {ticker}</dd></div>
        <div><dt>Implied market cap</dt><dd><CompactNumber value={formatSol(marketCapLamports)} /> SOL</dd></div>
        <div><dt>Virtual liquidity</dt><dd><CompactNumber value={formatSol(liquidityLamports)} /> SOL</dd></div>
        <div><dt>Session volume</dt><dd><CompactNumber value={formatSol(snapshot.volume)} /> SOL across {snapshot.tradeCount} trades</dd></div>
        <div><dt>Virtual reserves</dt><dd><CompactNumber value={formatSol(snapshot.reserves.sol)} /> SOL · <CompactNumber value={formatTokens(snapshot.reserves.tokens)} /> {ticker}</dd></div>
      </dl>
      <p><label className="graduation">Graduation <progress value={progress} max={100} /> {progress.toFixed(2)}%</label></p>
      {snapshot.graduatedAt !== null && (
        <details>
          <summary>Token details</summary>
          <fieldset disabled>
            <legend>Metadata</legend>
            <p><label>Image <input type="file" accept="image/*" /></label></p>
            <p><label>Description <textarea /></label></p>
            <p><label>X / Twitter <input type="url" /></label></p>
            <p><label>Telegram <input type="url" /></label></p>
            <p><label>Website <input type="url" /></label></p>
            <button type="button">Save</button>
          </fieldset>
        </details>
      )}
    </section>
  )
}
