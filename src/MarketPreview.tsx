import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { devnetExplorer } from './core/blockchain/network'
import { formatTokens } from './core/market/curve'
import { chartPoints, marketMetrics, sessionMarkets, type MarketSnapshot } from './core/market/runtime'
import { formatSol } from './core/wallet/amount'

function formatPrice(price: number) {
  return price < 1e-12 ? price.toExponential(3) : price.toLocaleString('en-US', { maximumFractionDigits: 12 })
}

function PriceChart({ snapshot }: { snapshot: MarketSnapshot }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context || !canvas.current) return
    const { width, height } = canvas.current
    const points = chartPoints(snapshot)
    const prices = points.map(point => point.price)
    const minimum = Math.min(...prices)
    const maximum = Math.max(...prices)
    const spread = maximum - minimum
    const duration = Math.max(1, points.at(-1)!.time - points[0].time)
    const left = 95
    const right = width - 12
    const top = 16
    const bottom = height - 16

    context.clearRect(0, 0, width, height)
    context.font = '12px sans-serif'
    context.fillStyle = '#1e293b'
    context.fillText(formatPrice(maximum), 4, top + 4)
    if (spread > 0) context.fillText(formatPrice(minimum), 4, bottom + 4)
    context.strokeStyle = '#a0aec0'
    context.lineWidth = 1
    context.strokeRect(left, top, right - left, bottom - top)
    context.beginPath()
    context.strokeStyle = '#14684a'
    context.lineWidth = 2
    for (const [index, point] of points.entries()) {
      const x = left + (point.time - points[0].time) / duration * (right - left)
      const y = spread ? bottom - (point.price - minimum) / spread * (bottom - top) : (top + bottom) / 2
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
      if (index === points.length - 1 && points.length === 1) {
        context.lineTo(x + 2, y)
      }
    }
    context.stroke()
  }, [snapshot])

  return (
    <figure style={{ marginInline: 0 }}>
      <canvas ref={canvas} width={600} height={150} role="img" aria-label="Line chart of simulated market prices over time" style={{ width: '100%', maxWidth: 600, height: 'auto' }} />
      <figcaption>Recent market prices in SOL per token</figcaption>
    </figure>
  )
}

export function MarketPreview({ market, ticker }: { market: string; ticker: string }) {
  const subscribe = useCallback((listener: () => void) => sessionMarkets.subscribe(market, listener), [market])
  const read = useCallback(() => sessionMarkets.snapshot(market), [market])
  const snapshot = useSyncExternalStore(subscribe, read, () => null)
  if (!snapshot) return null
  const { price, marketCapLamports, liquidityLamports, progress } = marketMetrics(snapshot)

  return (
    <section aria-labelledby="market-preview-title">
      <h3 id="market-preview-title">Simulated market</h3>
      <dl>
        <dt>Simulation profile</dt>
        <dd>{snapshot.profile}</dd>
        <dt>Price</dt>
        <dd>{formatPrice(price)} SOL per {ticker}</dd>
        <dt>Implied market cap</dt>
        <dd>{formatSol(marketCapLamports)} SOL</dd>
        <dt>Virtual liquidity</dt>
        <dd>{formatSol(liquidityLamports)} SOL</dd>
        <dt>Virtual reserves</dt>
        <dd>{formatSol(snapshot.reserves.sol)} SOL · {formatTokens(snapshot.reserves.tokens)} {ticker}</dd>
        <dt>Session volume</dt>
        <dd>{formatSol(snapshot.volume)} SOL across {snapshot.tradeCount} trades</dd>
      </dl>
      <p><label>Graduation <progress value={progress} max={100} /> {progress.toFixed(2)}%</label></p>
      {snapshot.graduatedAt !== null && <p role="status">Graduated. Simulated trades now occur four times as often.</p>}
      <PriceChart snapshot={snapshot} />
      <h4>Recent trades</h4>
      {snapshot.events.length === 0 ? <p>Waiting for the first trade.</p> : (
        <ul>{snapshot.events.slice(-6).reverse().map(event => (
          <li key={event.sequence}>
            {event.source === 'simulated' ? 'Simulated' : 'Settled on devnet'} {event.quote.direction} · {formatTokens(event.quote.tokenAmount)} {ticker} · {formatSol(event.quote.solAmount)} SOL
            {event.source === 'settled' && <> · <a href={devnetExplorer('tx', event.signature)} target="_blank" rel="noreferrer">Transaction</a></>}
          </li>
        ))}</ul>
      )}
    </section>
  )
}
