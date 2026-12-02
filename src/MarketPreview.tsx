import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { devnetExplorer } from './core/blockchain/network'
import { CANDLE_INTERVAL_MS, type Candle } from './core/market/candles'
import { formatTokens } from './core/market/curve'
import { marketMetrics, sessionMarkets } from './core/market/runtime'
import { formatSol } from './core/wallet/amount'

function formatPrice(price: number) {
  return price < 1e-12 ? price.toExponential(3) : price.toLocaleString('en-US', { maximumFractionDigits: 12 })
}

const clockTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

function PriceChart({ candles }: { candles: readonly Candle[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = candles.at(-1)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context || !canvas.current) return
    const { width, height } = canvas.current
    context.clearRect(0, 0, width, height)
    if (!last) return
    const minimum = Math.min(...candles.map(candle => candle.low))
    const maximum = Math.max(...candles.map(candle => candle.high))
    const span = maximum - minimum || maximum * 0.02
    const floor = minimum - span * 0.06
    const ceiling = maximum + span * 0.06
    const left = 95
    const right = width - 12
    const top = 16
    const bottom = height - 25
    const slots = Math.max(8, (last.time - candles[0].time) / CANDLE_INTERVAL_MS + 1)
    const periodWidth = (right - left) / slots
    const bodyWidth = Math.min(17, periodWidth * 0.64)
    const start = last.time - (slots - 1) * CANDLE_INTERVAL_MS
    const y = (price: number) => bottom - (price - floor) / (ceiling - floor) * (bottom - top)

    context.font = '12px sans-serif'
    context.lineWidth = 1
    context.textAlign = 'left'
    for (const price of maximum === minimum ? [maximum] : [maximum, (maximum + minimum) / 2, minimum]) {
      const height = y(price)
      context.fillStyle = '#334155'
      context.fillText(formatPrice(price), 4, height + 4, left - 12)
      context.strokeStyle = '#cbd5e1'
      context.beginPath()
      context.moveTo(left, height)
      context.lineTo(right, height)
      context.stroke()
    }

    for (const candle of candles) {
      const x = left + ((candle.time - start) / CANDLE_INTERVAL_MS + 0.5) * periodWidth
      const color = candle.close >= candle.open ? '#168052' : '#b91c1c'
      context.strokeStyle = color
      context.fillStyle = color
      context.beginPath()
      context.moveTo(x, y(candle.high))
      context.lineTo(x, y(candle.low))
      context.stroke()
      const open = y(candle.open)
      const close = y(candle.close)
      context.fillRect(x - bodyWidth / 2, Math.min(open, close), bodyWidth, Math.max(2, Math.abs(open - close)))
    }

    context.fillStyle = '#334155'
    context.fillText(clockTime.format(start), left, height - 4)
    context.textAlign = 'right'
    context.fillText(clockTime.format(last.time), right, height - 4)
  }, [candles, last])

  return (
    <figure style={{ marginInline: 0 }}>
      <canvas ref={canvas} width={650} height={230} role="img" aria-label="One-second candlestick chart of simulated market prices" style={{ width: '100%', maxWidth: 650, height: 'auto' }} />
      <figcaption>
        1-second candles · SOL per token
        {last && <><br />Open {formatPrice(last.open)} · High {formatPrice(last.high)} · Low {formatPrice(last.low)} · Close {formatPrice(last.close)}</>}
      </figcaption>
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
      <h4 id="market-preview-title">Simulated market</h4>
      <PriceChart candles={snapshot.candles} />
      <dl className="metric-grid">
        <div><dt>Price</dt><dd>{formatPrice(price)} SOL per {ticker}</dd></div>
        <div><dt>Implied market cap</dt><dd>{formatSol(marketCapLamports)} SOL</dd></div>
        <div><dt>Virtual liquidity</dt><dd>{formatSol(liquidityLamports)} SOL</dd></div>
        <div><dt>Session volume</dt><dd>{formatSol(snapshot.volume)} SOL across {snapshot.tradeCount} trades</dd></div>
        <div><dt>Virtual reserves</dt><dd>{formatSol(snapshot.reserves.sol)} SOL · {formatTokens(snapshot.reserves.tokens)} {ticker}</dd></div>
        <div><dt>Simulation profile</dt><dd>{snapshot.profile}</dd></div>
      </dl>
      <p><label>Graduation <progress value={progress} max={100} /> {progress.toFixed(2)}%</label></p>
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
